import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, type Scope } from '../../services/api';
import { Alert, Button, errorText, Loading, TextField } from '../../ui';

/** Enrol an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy). */
export const TwoFactorSetup: React.FC<{ scope: Scope; onDone: () => void; onCancel?: () => void }> = ({ scope, onDone, onCancel }) => {
  const [setup, setSetup] = useState<{ secret: string; url: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .twoFactorSetup(scope)
      .then(async (r) => {
        const qr = await QRCode.toDataURL(r.otpauth_url, { margin: 1, width: 200 });
        if (active) setSetup({ secret: r.secret, url: r.otpauth_url, qr });
      })
      .catch((e) => active && setError(errorText(e)));
    return () => {
      active = false;
    };
  }, [scope]);

  return (
    <div className="space-y-4 text-sm">
      <h2 className="text-lg font-semibold">Set up two-factor sign-in</h2>
      <p className="text-brand-muted">You will need a code from an app such as Google Authenticator, Microsoft Authenticator or 1Password each time you sign in.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>In the app, add an account.</li>
        <li>Scan this QR code. On this phone, use “Open in app” instead.</li>
        <li>Enter the 6-digit code it shows.</li>
      </ol>
      {setup ? (
        <div className="flex flex-col items-center gap-2">
          <img src={setup.qr} alt="QR code for your authenticator app" width={200} height={200} />
          <a href={setup.url} className="text-brand-forest underline">Open in app</a>
          <p className="text-center text-xs text-brand-muted">Or type this key:<br /><span className="break-all font-mono text-brand-dark">{setup.secret}</span></p>
        </div>
      ) : (
        !error && <Loading rows={3} />
      )}
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api.twoFactorEnable(scope, code);
            onDone();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <TextField label="6-digit code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(v) => setCode(v.replace(/\D/g, ''))} />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          {onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}
          <Button type="submit" busy={busy} disabled={code.length !== 6 || !setup}>Turn on</Button>
        </div>
      </form>
    </div>
  );
};
