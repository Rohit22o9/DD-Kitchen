import React, { useId, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import { api, formatDateTime } from '../services/api';
import type { PasswordInvite, Permission, StaffDirectory, StaffRole, User } from '../types';
import { useLoad } from '../lib/useLoad';
import { Alert, Badge, Button, Card, Checkbox, cn, DataTable, Dialog, errorText, Loaded, PageHeader, TextField, useFeedback } from '../ui';
import { useStaff } from './context';
import { copyText } from './shared';

const NAMES: Record<Permission, string> = { bookings: 'Bookings', payments: 'Payments', storage: 'Storage', customers: 'Customers', enquiries: 'Enquiries', availability: 'Closed times', settings: 'Prices and details', reports: 'Reports' };

export const Team: React.FC = () => {
  const { user: me, version } = useStaff();
  const state = useLoad(() => api.staffAccounts(), [version]);
  const [editing, setEditing] = useState<User | null>(null);
  const [adding, setAdding] = useState(false);
  const [invite, setInvite] = useState<{ user: User; invite: PasswordInvite } | null>(null);
  return (
    <>
      <PageHeader title="Staff accounts" text="Who can sign in to this console, and what they can do." actions={<Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden /> Add staff</Button>} />
      <Card flush>
        <Loaded state={state}>
          {(d) => (
            <DataTable<User>
              caption="Staff accounts"
              rows={d.staff}
              rowKey={(u) => String(u.id)}
              onOpen={setEditing}
              columns={[
                { header: 'Name', cell: (u) => <>{u.full_name}{u.id === me.id && ' (you)'}</> },
                { header: 'Email', cell: (u) => <span className="break-all">{u.email}</span> },
                { header: 'Access', cell: (u) => (u.role === 'super_admin' ? 'Super admin: everything' : u.permissions?.length === Object.keys(NAMES).length ? 'Staff: all staff areas' : u.permissions?.length ? `Staff: ${u.permissions.map((p) => NAMES[p]).join(', ')}` : 'Staff: nothing yet') },
                { header: 'Two-factor', cell: (u) => <Badge tone={u.two_factor_enabled ? 'green' : 'amber'}>{u.two_factor_enabled ? 'On' : 'Off'}</Badge> },
                { header: 'Last signed in', cell: (u) => (u.last_login_at ? formatDateTime(u.last_login_at) : 'Never') },
                { header: 'Account', cell: (u) => (u.disabled ? <Badge tone="red">Disabled</Badge> : <Badge>Active</Badge>) },
              ]}
            />
          )}
        </Loaded>
      </Card>
      {state.data && !state.data.two_factor_required && <Alert tone="warning" className="mt-4">Two-factor sign-in is optional for staff on this server. Setting REQUIRE_ADMIN_2FA makes it required.</Alert>}
      {(adding || editing) && state.data && <StaffDialog directory={state.data} account={editing} onClose={() => { setAdding(false); setEditing(null); }} onInvite={(user, i) => setInvite({ user, invite: i })} />}
      {invite && <InviteDialog {...invite} onClose={() => setInvite(null)} />}
    </>
  );
};

const StaffDialog: React.FC<{ directory: StaffDirectory; account: User | null; onClose: () => void; onInvite: (u: User, i: PasswordInvite) => void }> = ({ directory, account: a, onClose, onInvite }) => {
  const { user: me, changed } = useStaff();
  const { toast, confirm } = useFeedback();
  const self = a?.id === me.id;
  const [name, setName] = useState(a?.full_name || '');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>((a?.role as StaffRole) || 'staff_admin');
  const [perms, setPerms] = useState<Permission[]>(a?.role === 'staff_admin' ? a.permissions || [] : ['bookings', 'storage', 'customers', 'enquiries', 'availability']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const keys = Object.keys(directory.permissions) as Permission[];

  return (
    <Dialog title={a ? a.full_name : 'Add staff'} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" form={id} busy={busy}>{a ? 'Save' : 'Create account'}</Button></>}>
      <form
        id={id}
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            if (a) {
              await api.updateStaff(String(a.id), { full_name: name.trim(), ...(self ? {} : { role, permissions: role === 'staff_admin' ? perms : undefined }) });
              toast('Staff account saved.');
            } else {
              const r = await api.createStaff({ full_name: name.trim(), email: email.trim(), role, permissions: role === 'staff_admin' ? perms : undefined });
              onInvite(r.staff, r.invite);
            }
            changed();
            onClose();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <TextField label="Full name" required maxLength={120} value={name} onChange={setName} />
        {a ? <p className="break-all text-sm text-brand-muted">{a.email}</p> : <TextField label="Work email" type="email" required value={email} onChange={setEmail} hint="They sign in with this. Use one account per person." />}
        {self ? (
          <Alert>You can't change your own access. Another super admin can.</Alert>
        ) : (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Role</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {([['staff_admin', 'Staff', 'Only the areas you tick below'], ['super_admin', 'Super admin', 'Everything, including invoices and staff accounts']] as const).map(([v, l, h]) => (
                  <label key={v} className={cn('flex cursor-pointer gap-3 rounded-lg border p-3 text-sm', role === v ? 'border-brand-forest bg-brand-mint' : 'border-line')}>
                    <input type="radio" name="role" className="mt-0.5 h-4 w-4 accent-brand-forest" checked={role === v} onChange={() => setRole(v)} />
                    <span><span className="block font-semibold">{l}</span><span className="text-brand-muted">{h}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            {role === 'staff_admin' && (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Areas</legend>
                <div className="space-y-3">
                  {keys.map((k) => <Checkbox key={k} checked={perms.includes(k)} onChange={(on) => setPerms(on ? [...perms, k] : perms.filter((p) => p !== k))}><span className="font-medium">{NAMES[k]}</span><span className="block text-brand-muted">{directory.permissions[k]}</span></Checkbox>)}
                </div>
              </fieldset>
            )}
          </>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        {a && !self && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {!a.disabled && <Button size="sm" variant="secondary" onClick={() => confirm({ title: 'Create a new password link?', body: `${a.full_name} can use it to choose a new password. Any earlier link stops working.`, confirm: 'Create link', run: async () => { const r = await api.staffPasswordLink(String(a.id)); onInvite(r.staff, r.invite); onClose(); } })}>New password link</Button>}
            {a.two_factor_enabled && <Button size="sm" variant="secondary" onClick={() => confirm({ title: 'Reset two-factor sign-in?', body: `Use this only if ${a.full_name} has lost their phone, and check that it is really them. They are signed out, and until they set it up again their password alone is enough.`, confirm: 'Reset two-factor', danger: true, run: async () => { await api.staffReset2fa(String(a.id)); changed(); onClose(); }, done: 'Two-factor reset.' })}>Reset two-factor</Button>}
            <Button size="sm" variant="ghost" className={a.disabled ? '' : 'text-red-700 hover:bg-red-50'} onClick={() => confirm({ title: a.disabled ? 'Re-enable this account?' : 'Disable this account?', body: a.disabled ? 'They can sign in again with the same access.' : 'They are signed out straight away and cannot sign in.', confirm: a.disabled ? 'Re-enable' : 'Disable account', danger: !a.disabled, run: async () => { await api.updateStaff(String(a.id), { disabled: !a.disabled }); changed(); onClose(); }, done: a.disabled ? 'Account re-enabled.' : 'Account disabled.' })}>{a.disabled ? 'Re-enable account' : 'Disable account'}</Button>
          </div>
        )}
      </form>
    </Dialog>
  );
};

const InviteDialog: React.FC<{ user: User; invite: PasswordInvite; onClose: () => void }> = ({ user, invite, onClose }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog title="Password link" size="sm" onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      {invite.emailed ? (
        <Alert tone="success">A link to choose a password is being emailed to {user.email}. It works for {invite.expires_in_hours} hours.</Alert>
      ) : (
        <div className="space-y-3 text-sm">
          <Alert tone="warning" title="Pass this on yourself">Email is not set up, so nothing was sent. This link is shown only once.</Alert>
          <p>Send it privately to {user.full_name}. It lets them choose a password and works for {invite.expires_in_hours} hours.</p>
          <p className="break-all rounded-lg bg-gray-100 p-3 font-mono text-xs">{invite.link}</p>
          <Button variant="secondary" onClick={() => invite.link && copyText(invite.link).then(() => setCopied(true))}><Copy className="h-4 w-4" aria-hidden /> {copied ? 'Copied' : 'Copy link'}</Button>
        </div>
      )}
    </Dialog>
  );
};
