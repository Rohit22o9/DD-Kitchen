import React, { useState } from 'react';
import { FileText, Mail, Phone } from 'lucide-react';
import { api, formatDateTime, formatDisplayDate, formatMoney } from '../services/api';
import type { DocumentKind, User } from '../types';
import { bookingStatus, leaseLabel, shiftLabel, STORAGE_LABELS } from '../lib/booking';
import { go, useRoute } from '../lib/route';
import { useDebounced, useLoad } from '../lib/useLoad';
import { Alert, Badge, Button, Card, DataTable, Details, Dialog, Empty, errorText, Loaded, PageHeader, Pager, SearchBox, Tabs, useFeedback } from '../ui';
import { useStaff } from './context';

const DOCS: { kind: DocumentKind; label: string; field: 'food_safety_cert_name' | 'liability_insurance_name' }[] = [
  { kind: 'food_safety_cert', label: 'Food Safety Supervisor certificate', field: 'food_safety_cert_name' },
  { kind: 'liability_insurance', label: 'Public liability insurance', field: 'liability_insurance_name' },
];

export const Customers: React.FC = () => {
  const { version } = useStaff();
  const { params } = useRoute();
  const open = params.get('id');
  const [documents, setDocuments] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());
  const state = useLoad(() => api.staffCustomers({ page, search: term, documents: documents === 'all' ? undefined : documents }), [page, term, documents, version]);
  return (
    <>
      <PageHeader title="Customers" text="Accounts and compliance documents." />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs label="Show" value={documents} onChange={(v) => { setDocuments(v); setPage(1); }} items={[{ value: 'all', label: 'All' }, { value: 'missing', label: 'Documents missing' }, { value: 'complete', label: 'Documents on file' }]} />
        <SearchBox label="Search customers" placeholder="Name, business, email, phone" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
      </div>
      <Card flush>
        <Loaded state={state}>
          {(d) =>
            d.items.length ? (
              <>
                <DataTable<User>
                  caption="Customers"
                  rows={d.items}
                  rowKey={(u) => String(u.id)}
                  onOpen={(u) => go(`admin/customers?id=${u.id}`)}
                  columns={[
                    { header: 'Name', cell: (u) => u.full_name },
                    { header: 'Business', cell: (u) => u.business_name || '—' },
                    { header: 'Email', cell: (u) => <span className="break-all">{u.email}</span> },
                    { header: 'Phone', cell: (u) => <span className="whitespace-nowrap">{u.phone || '—'}</span> },
                    { header: 'Documents', cell: (u) => { const n = DOCS.filter((x) => u[x.field]).length; return <Badge tone={n === 2 ? 'green' : 'amber'}>{n} of 2</Badge>; } },
                    { header: 'Account', cell: (u) => (u.disabled ? <Badge tone="red">Disabled</Badge> : <Badge>Active</Badge>) },
                  ]}
                />
                <Pager page={d.page} pages={d.pages} total={d.total} noun="customer" onPage={setPage} />
              </>
            ) : (
              <Empty title={term ? 'No customers match that search' : 'No customers here yet'} />
            )
          }
        </Loaded>
      </Card>
      {open && <CustomerPanel key={open} id={open} onClose={() => go('admin/customers')} />}
    </>
  );
};

const CustomerPanel: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { can, changed, version } = useStaff();
  const { confirm, toast } = useFeedback();
  const state = useLoad(() => api.staffCustomer(id), [id, version]);
  const u = state.data?.user;
  const toggle = () =>
    confirm({
      title: u!.disabled ? 'Re-enable this account?' : 'Disable this account?',
      body: u!.disabled ? 'They can sign in and book again.' : 'They are signed out and cannot sign in or book. Existing bookings stay as they are, so cancel those separately if needed.',
      input: u!.disabled ? undefined : { label: 'Reason', hint: 'Only staff can see this.' },
      confirm: u!.disabled ? 'Re-enable account' : 'Disable account',
      danger: !u!.disabled,
      run: async (reason) => {
        await api.staffSetCustomerDisabled(id, !u!.disabled, reason);
        changed();
      },
      done: u!.disabled ? 'Account re-enabled.' : 'Account disabled.',
    });
  return (
    <Dialog side title={u?.full_name || 'Customer'} onClose={onClose} footer={u && <Button variant="ghost" className={u.disabled ? '' : 'text-red-700 hover:bg-red-50'} onClick={toggle}>{u.disabled ? 'Re-enable account' : 'Disable account'}</Button>}>
      <Loaded state={state} rows={7}>
        {({ user, bookings, storage }) => (
          <div className="space-y-6">
            {user.disabled && <Alert tone="warning" title="This account is disabled">{user.disabled_reason}</Alert>}
            <section>
              {user.business_name && <p className="mb-2 font-semibold">{user.business_name}</p>}
              <div className="flex flex-wrap gap-2 text-sm">
                <a className="inline-flex min-h-10 items-center gap-2 break-all rounded-lg border border-line px-3 hover:bg-brand-mint" href={`mailto:${user.email}`}><Mail className="h-4 w-4 shrink-0" aria-hidden /> {user.email}</a>
                {user.phone && <a className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 hover:bg-brand-mint" href={`tel:${user.phone.replace(/[^+\d]/g, '')}`}><Phone className="h-4 w-4" aria-hidden /> {user.phone}</a>}
              </div>
              <div className="mt-3"><Details items={[['ABN', user.abn], ['Email confirmed', user.email_verified ? 'Yes' : 'Not yet'], ['Joined', formatDateTime(user.created_at)], ['Last signed in', user.last_login_at ? formatDateTime(user.last_login_at) : 'Never']]} /></div>
            </section>
            <section>
              <h3 className="mb-2 font-semibold">Documents</h3>
              <ul className="space-y-2">
                {DOCS.map((d) => (
                  <li key={d.kind} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-brand-muted" aria-hidden /><span className="min-w-0"><span className="block font-medium">{d.label}</span><span className="block truncate text-brand-muted">{user[d.field] || 'Not uploaded'}</span></span></span>
                    {user[d.field] && <Button size="sm" variant="secondary" onClick={() => api.staffOpenDocument(String(user.id), d.kind).catch((e) => toast(errorText(e), 'error'))}>Open</Button>}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-brand-muted">Check the expiry date and cover on the document itself.</p>
            </section>
            {can('bookings') && (
              <section>
                <h3 className="mb-2 font-semibold">Kitchen bookings</h3>
                {bookings.length === 0 ? <p className="text-sm text-brand-muted">None yet.</p> : (
                  <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                    {bookings.map((b) => { const s = bookingStatus(b); return <li key={b.reference_code}><a href={`#admin/bookings?ref=${b.reference_code}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-brand-cream"><span>{shiftLabel(b)}<span className="block text-brand-muted">{formatMoney(b.total_price)}</span></span><Badge tone={s.tone}>{s.label}</Badge></a></li>; })}
                  </ul>
                )}
              </section>
            )}
            {can('storage') && storage.length > 0 && (
              <section>
                <h3 className="mb-2 font-semibold">Storage</h3>
                <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                  {storage.map((s) => { const x = bookingStatus(s); return <li key={s.reference_code}><a href={`#admin/storage?ref=${s.reference_code}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-brand-cream"><span>{STORAGE_LABELS[s.storage_type]}<span className="block text-brand-muted">{leaseLabel(s)}</span></span><Badge tone={x.tone}>{x.label}</Badge></a></li>; })}
                </ul>
              </section>
            )}
            <p className="text-xs text-brand-muted">Customer since {formatDisplayDate(user.created_at)}</p>
          </div>
        )}
      </Loaded>
    </Dialog>
  );
};
