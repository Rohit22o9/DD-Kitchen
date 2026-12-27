import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { User } from '../../types';
import { go, useRoute } from '../../lib/route';
import { Alert, Button, Dialog, errorText, Loading, TextField } from '../../ui';

/**
 * Links from emails, and from a super admin:
 *   #reset-password?token=…  choose a new password (customers and staff)
 *   #verify-email?token=…    confirm the email address
 */
export const AccountLinks: React.FC<{ onSignedIn: (u: User) => void }> = ({ onSignedIn }) => {
  const { segments, params } = useRoute();
  const kind = segments[0];
  const token = params.get('token') || '';
  if (kind !== 'reset-password' && kind !== 'verify-email') return null;
  return kind === 'reset-password' ? <Reset key={token} token={token} onSignedIn={onSignedIn} /> : <Verify key={token} token={token} onSignedIn={onSignedIn} />;
};

const Reset: React.FC<{ token: string; onSignedIn: (u: User) => void }> = ({ token, onSignedIn }) => {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [done, setDone] = useState<{ text: string; next: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (done)
    return (
      <Dialog title="Password saved" size="sm" onClose={() => go(done.next)} footer={<Button onClick={() => go(done.next)}>Continue</Button>}>
        <Alert tone="success">{done.text}</Alert>
      </Dialog>
    );
  return (
    <Dialog title="Choose a password" size="sm" onClose={() => go('')} dirty={Boolean(password)}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (password !== repeat) return setError('The passwords do not match.');
          setBusy(true);
          try {
            const r = await api.resetPassword(token, password);
            const staff = Boolean(r.user && r.user.role !== 'hirer');
            if (r.user && !staff && api.getUserToken()) {
              onSignedIn(r.user);
              setDone({ text: 'You are signed in.', next: 'customer' });
            } else setDone({ text: 'You can now sign in with it.', next: staff ? 'admin' : '' });
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <TextField label="New password" type="password" autoComplete="new-password" required minLength={10} value={password} onChange={setPassword} hint="At least 10 characters, or 12 for staff. A few unrelated words work well." />
        <TextField label="New password again" type="password" autoComplete="new-password" required value={repeat} onChange={setRepeat} />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" className="w-full" busy={busy}>Save password</Button>
      </form>
    </Dialog>
  );
};

const Verify: React.FC<{ token: string; onSignedIn: (u: User) => void }> = ({ token, onSignedIn }) => {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async () => {
    try {
      const u = await api.verifyEmail(token);
      setMessage(`${u.email} is confirmed.`);
      if (api.getCurrentUser()?.email === u.email) onSignedIn(u);
    } catch (err) {
      setError(errorText(err));
    }
  }, [token, onSignedIn]);
  // Links work once, so only the first run counts (React runs effects twice in development).
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!started) {
      setStarted(true);
      void run();
    }
  }, [started, run]);
  const close = () => go(api.getUserToken() ? 'customer' : '');
  return (
    <Dialog title="Confirm your email" size="sm" onClose={close} footer={<Button onClick={close}>Continue</Button>}>
      {message ? <Alert tone="success">{message}</Alert> : error ? <Alert tone="error">{error}</Alert> : <Loading rows={1} label="Confirming" />}
    </Dialog>
  );
};
