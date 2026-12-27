import React, { useRef, useState } from 'react';
import { api, formatDisplayDate } from '../services/api';
import type { DocumentKind } from '../types';
import { go } from '../lib/route';
import { Alert, Button, Card, errorText, PageHeader, TextField, useFeedback } from '../ui';
import { SecuritySettings } from '../components/account/SecuritySettings';
import { useSession } from '../session';

export const Account: React.FC = () => {
  const { user, setUser } = useSession();
  const { toast } = useFeedback();
  const [exporting, setExporting] = useState(false);
  if (!user) return null;
  return (
    <>
      <PageHeader title="Account" text={user.email} />
      <div className="space-y-5">
        <Profile />
        <Card title="Documents" flush>
          <Doc kind="food_safety_cert" label="Food Safety Supervisor certificate" name={user.food_safety_cert_name} />
          <Doc kind="liability_insurance" label="Public liability insurance" name={user.liability_insurance_name} />
        </Card>
        <SecuritySettings scope="user" user={user} onUser={setUser} onSignedOut={() => { setUser(null); go(''); }} />
        <Card title="Your data">
          <p className="mb-4 text-sm text-brand-muted">Download the details, bookings and invoices we hold for you. To close your account, contact us from the Help page.{user.terms_accepted_at && ` You accepted our terms on ${formatDisplayDate(user.terms_accepted_at)}.`}</p>
          <Button variant="secondary" busy={exporting} onClick={async () => { setExporting(true); try { await api.exportMyData(); } catch (e) { toast(errorText(e), 'error'); } finally { setExporting(false); } }}>Download my data</Button>
        </Card>
      </div>
    </>
  );
};

const Profile: React.FC = () => {
  const { user, setUser } = useSession();
  const { toast } = useFeedback();
  const [f, setF] = useState({ full_name: user?.full_name || '', phone: user?.phone || '', business_name: user?.business_name || '', abn: user?.abn || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <Card title="Your details">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            setUser(await api.updateUserProfile({ ...f, phone: f.phone.trim() || undefined }));
            toast('Details saved.');
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Full name" autoComplete="name" required maxLength={120} value={f.full_name} onChange={set('full_name')} />
          <TextField label="Phone" type="tel" autoComplete="tel" minLength={8} maxLength={32} value={f.phone} onChange={set('phone')} />
          <TextField label="Business name" optional maxLength={160} value={f.business_name} onChange={set('business_name')} />
          <TextField label="ABN" optional inputMode="numeric" value={f.abn} onChange={set('abn')} hint="Printed on your invoices." />
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" busy={busy}>Save details</Button>
      </form>
    </Card>
  );
};

const Doc: React.FC<{ kind: DocumentKind; label: string; name?: string }> = ({ kind, label, name }) => {
  const { setUser } = useSession();
  const { toast } = useFeedback();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 last:border-0 sm:px-5">
      <div className="min-w-0"><p className="font-medium">{label}</p><p className="truncate text-sm text-brand-muted">{name || 'Not uploaded. PDF, JPG or PNG, up to 5 MB.'}</p></div>
      <div className="flex gap-2">
        {name && <Button size="sm" variant="ghost" aria-label={`View ${label}`} onClick={() => api.openMyDocument(kind).catch((e) => toast(errorText(e), 'error'))}>View</Button>}
        <Button size="sm" variant="secondary" busy={busy} aria-label={`${name ? 'Replace' : 'Upload'} ${label}`} onClick={() => input.current?.click()}>{name ? 'Replace' : 'Upload'}</Button>
        <input
          ref={input}
          type="file"
          hidden
          aria-label={label}
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            try {
              setUser(await api.uploadDocument(kind, file));
              toast('Document uploaded.');
            } catch (err) {
              toast(errorText(err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
    </div>
  );
};
