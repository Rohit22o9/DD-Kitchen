import React, { useState } from 'react';
import { api, type Scope } from '../../services/api';
import type { User } from '../../types';
import { Alert, Badge, Button, Card, Dialog, errorText, TextField, useFeedback } from '../../ui';
import { TwoFactorSetup } from './TwoFactorSetup';

/** Password, two-factor and sessions. The same for customers and staff. */
export const SecuritySettings: React.FC<{ scope: Scope; user: User; onUser: (u: User) => void; onSignedOut: () => void }> = ({ scope, user, onUser, onSignedOut }) => {
  const { toast, confirm } = useFeedback();
  const min = scope === 'staff' ? 12 : 10;
  const [f, setF] = useState({ current: '', next: '', repeat: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'on' | 'off' | null>(null);
  return (
    <>
      <Card title="Password">
        <form
          className="max-w-md space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            if (f.next !== f.repeat) return setError('The new passwords do not match.');
            setBusy(true);
            try {
              onUser(await api.changePassword(f.current, f.next, scope));
              setF({ current: '', next: '', repeat: '' });
              toast('Password changed. Other devices were signed out.');
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <TextField label="Current password" type="password" autoComplete="current-password" required value={f.current} onChange={(current) => setF({ ...f, current })} />
          <TextField label="New password" type="password" autoComplete="new-password" required minLength={min} value={f.next} onChange={(next) => setF({ ...f, next })} hint={`At least ${min} characters. A few unrelated words work well.`} />
          <TextField label="New password again" type="password" autoComplete="new-password" required value={f.repeat} onChange={(repeat) => setF({ ...f, repeat })} />
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" busy={busy}>Change password</Button>
        </form>
      </Card>
      <Card title="Two-factor sign-in" action={<Badge tone={user.two_factor_enabled ? 'green' : 'neutral'}>{user.two_factor_enabled ? 'On' : 'Off'}</Badge>}>
        <p className="mb-4 text-sm text-brand-muted">Asks for a code from your phone as well as your password, so a stolen password is not enough.</p>
        {user.two_factor_enabled ? <Button variant="secondary" onClick={() => setDialog('off')}>Turn off</Button> : <Button onClick={() => setDialog('on')}>Set up</Button>}
      </Card>
      <Card title="Signed in elsewhere?">
        <p className="mb-4 text-sm text-brand-muted">Signs you out on every phone and computer, including this one.</p>
        <Button variant="secondary" onClick={() => confirm({ title: 'Sign out everywhere?', body: 'You will need to sign in again on this device too.', confirm: 'Sign out everywhere', run: async () => { await api.logoutEverywhere(scope); onSignedOut(); } })}>Sign out everywhere</Button>
      </Card>
      {dialog === 'on' && <Dialog title="Two-factor sign-in" size="sm" onClose={() => setDialog(null)}><TwoFactorSetup scope={scope} onCancel={() => setDialog(null)} onDone={() => { setDialog(null); onUser({ ...user, two_factor_enabled: true }); toast('Two-factor sign-in is on.'); }} /></Dialog>}
      {dialog === 'off' && <TurnOff scope={scope} onClose={() => setDialog(null)} onDone={(u) => { setDialog(null); onUser(u); toast('Two-factor sign-in is off.'); }} />}
    </>
  );
};

const TurnOff: React.FC<{ scope: Scope; onClose: () => void; onDone: (u: User) => void }> = ({ scope, onClose, onDone }) => {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title="Turn off two-factor sign-in" size="sm" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            onDone((await api.twoFactorDisable(scope, password, code)).user);
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-brand-muted">Your password alone will be enough to sign in.</p>
        <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={setPassword} />
        <TextField label="Code from your authenticator app" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(v) => setCode(v.replace(/\D/g, ''))} />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="danger" busy={busy}>Turn off</Button>
      </form>
    </Dialog>
  );
};
