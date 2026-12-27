import React, { useId, useState } from 'react';
import { api, ApiError } from '../services/api';
import type { KitchenConfig, User } from '../types';
import { Alert, Button, Checkbox, Dialog, errorText, Field, TextField, useFeedback } from '../ui';

export type AuthMode = 'login' | 'signup' | 'forgot';

const TITLES: Record<AuthMode, string> = { login: 'Sign in', signup: 'Create an account', forgot: 'Reset your password' };

export const AuthDialog: React.FC<{ mode: AuthMode; reason?: string; config: KitchenConfig | null; onClose: () => void; onDone: (u: User) => void }> = ({ mode: initial, reason, config, onClose, onDone }) => {
  const [mode, setMode] = useState(initial);
  const [email, setEmail] = useState('');
  const swap = (m: AuthMode, label: string) => <button type="button" className="font-semibold text-brand-forest underline" onClick={() => setMode(m)}>{label}</button>;
  return (
    <Dialog title={TITLES[mode]} size={mode === 'signup' ? 'md' : 'sm'} onClose={onClose}>
      {reason && mode !== 'forgot' && <Alert className="mb-4">{reason}</Alert>}
      {mode === 'login' && <Login email={email} setEmail={setEmail} onDone={onDone} forgot={swap('forgot', 'Forgot your password?')} />}
      {mode === 'signup' && <SignUp email={email} setEmail={setEmail} onDone={onDone} />}
      {mode === 'forgot' && <Forgot email={email} setEmail={setEmail} config={config} />}
      <p className="mt-5 border-t border-line pt-4 text-center text-sm">
        {mode === 'login' ? <>New here? {swap('signup', 'Create an account')}</> : mode === 'signup' ? <>Already have an account? {swap('login', 'Sign in')}</> : swap('login', 'Back to sign in')}
      </p>
    </Dialog>
  );
};

interface Shared {
  email: string;
  setEmail: (v: string) => void;
}

const Login: React.FC<Shared & { onDone: (u: User) => void; forgot: React.ReactNode }> = ({ email, setEmail, onDone, forgot }) => {
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [needOtp, setNeedOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          onDone((await api.userLogin(email, password, otp)).user);
        } catch (err) {
          const wants = err instanceof ApiError && Boolean((err.details as { otp_required?: boolean })?.otp_required);
          if (wants && !needOtp) setNeedOtp(true);
          else setError(errorText(err));
          setOtp('');
          setBusy(false);
        }
      }}
    >
      <TextField label="Email" type="email" autoComplete="username" required value={email} onChange={setEmail} readOnly={needOtp} />
      <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={setPassword} readOnly={needOtp} />
      {needOtp && <TextField label="Code from your authenticator app" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus value={otp} onChange={(v) => setOtp(v.replace(/\D/g, ''))} />}
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" className="w-full" busy={busy}>Sign in</Button>
      <p className="text-center text-sm">{forgot}</p>
    </form>
  );
};

const SignUp: React.FC<Shared & { onDone: (u: User) => void }> = ({ email, setEmail, onDone }) => {
  const { toast } = useFeedback();
  const [f, setF] = useState({ full_name: '', phone: '', business_name: '', abn: '', password: '' });
  const [files, setFiles] = useState<{ cert: File | null; insurance: File | null }>({ cert: null, insurance: null });
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const auth = await api.userSignUp({ ...f, email, terms_accepted: terms });
          // The account exists now. A failed upload must not look like a failed sign-up.
          let user = auth.user;
          for (const [kind, file] of [['food_safety_cert', files.cert], ['liability_insurance', files.insurance]] as const) {
            if (!file) continue;
            try {
              user = await api.uploadDocument(kind, file);
            } catch (err) {
              toast(`Your account is ready, but ${file.name} was not uploaded: ${errorText(err)} You can add it under Account.`, 'error');
            }
          }
          onDone(user);
        } catch (err) {
          setError(errorText(err));
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" autoComplete="name" required maxLength={120} value={f.full_name} onChange={set('full_name')} />
        <TextField label="Phone" type="tel" autoComplete="tel" required minLength={8} maxLength={32} value={f.phone} onChange={set('phone')} hint="With the country code if it is not Australian." />
        <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={setEmail} wrapClass="sm:col-span-2" />
        <TextField label="Password" type="password" autoComplete="new-password" required minLength={10} value={f.password} onChange={set('password')} hint="At least 10 characters. A few unrelated words work well." wrapClass="sm:col-span-2" />
        <TextField label="Business name" autoComplete="organization" optional maxLength={160} value={f.business_name} onChange={set('business_name')} />
        <TextField label="ABN" optional inputMode="numeric" maxLength={14} value={f.abn} onChange={set('abn')} />
      </div>
      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Documents (you can add these later)</legend>
        <FileField label="Food Safety Supervisor certificate" file={files.cert} onFile={(cert) => setFiles({ ...files, cert })} />
        <FileField label="Public liability insurance" file={files.insurance} onFile={(insurance) => setFiles({ ...files, insurance })} />
        <p className="text-xs text-brand-muted">PDF, JPG or PNG, up to 5 MB each. We need both before your first shift.</p>
      </fieldset>
      <Checkbox required checked={terms} onChange={setTerms}>I agree to the <a href="#terms" target="_blank" rel="noopener" className="font-semibold underline">Terms and Conditions</a> and have read the <a href="#privacy" target="_blank" rel="noopener" className="font-semibold underline">privacy notice</a>.</Checkbox>
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" className="w-full" busy={busy}>Create account</Button>
    </form>
  );
};

const FileField: React.FC<{ label: string; file: File | null; onFile: (f: File | null) => void }> = ({ label, file, onFile }) => (
  <Field label={label} optional>
    {(p) => <input {...p} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-line file:bg-white file:px-3 file:font-semibold" onChange={(e) => onFile(e.target.files?.[0] || null)} aria-label={file ? `${label}: ${file.name}` : label} />}
  </Field>
);

const Forgot: React.FC<Shared & { config: KitchenConfig | null }> = ({ email, setEmail, config }) => {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  if (config && !config.email_enabled) return <Alert title="Please contact us">We can't send reset emails at the moment. Call {config.kitchen_phone} or email {config.kitchen_email} and we will help you get back in.</Alert>;
  if (sent) return <Alert tone="success" title="Check your email">If {email} has an account, a link is on its way. It can take a few minutes, so check your spam folder too.</Alert>;
  return (
    <form
      id={id}
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api.forgotPassword(email);
          setSent(true);
        } catch (err) {
          setError(errorText(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-brand-muted">We will email you a link to choose a new password.</p>
      <TextField label="Email" type="email" autoComplete="username" required value={email} onChange={setEmail} />
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" className="w-full" busy={busy}>Send link</Button>
    </form>
  );
};
