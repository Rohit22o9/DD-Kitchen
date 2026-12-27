import React, { useState } from 'react';
import { Mail, Phone } from 'lucide-react';
import { api, formatDateTime, formatDisplayDate, formatMoney } from '../services/api';
import type { StorageBooking } from '../types';
import { bookingStatus, isActive, leaseLabel, STORAGE_LABELS } from '../lib/booking';
import { go, useRoute } from '../lib/route';
import { useDebounced, useLoad } from '../lib/useLoad';
import { Alert, Badge, Button, Card, DataTable, Details, Dialog, Empty, errorText, Loaded, PageHeader, Pager, SearchBox, Tabs, TextArea, useFeedback } from '../ui';
import { useStaff } from './context';
import { useEmailNote, PaymentDialog } from './shared';

const FILTERS = [
  { value: 'active', label: 'Current and upcoming' },
  { value: 'pending', label: 'To approve' },
  { value: 'approved', label: 'Awaiting payment' },
  { value: 'refund_due', label: 'Refund due' },
  { value: 'completed', label: 'Finished' },
  { value: 'all', label: 'All' },
];

export const Storage: React.FC = () => {
  const { version } = useStaff();
  const { params } = useRoute();
  const open = params.get('ref');
  const [status, setStatus] = useState('active');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());
  const bays = useLoad(() => api.staffStorageBays(), [version]);
  const list = useLoad(() => api.staffStorage({ page, status: status === 'all' ? undefined : status, search: term }), [page, status, term, version]);
  const show = (s: StorageBooking) => go(`admin/storage?ref=${s.reference_code}`);

  return (
    <>
      <PageHeader title="Storage" text="Who has each bay, and what is coming up." />
      <div className="mb-6">
        <Loaded state={bays} rows={2}>
          {(all) => (
            <div className="grid gap-4 md:grid-cols-2">
              {all.map((b) => (
                <Card key={b.bay_number} title={`Bay ${b.bay_number}`} action={<Badge tone={b.current ? 'green' : 'neutral'}>{b.current ? 'In use' : 'Free today'}</Badge>}>
                  {b.current ? (
                    <button type="button" onClick={() => show(b.current!)} className="block text-left">
                      <span className="block font-semibold text-brand-forest underline-offset-2 hover:underline">{b.current.business_name || b.current.full_name}</span>
                      <span className="block text-sm text-brand-muted">{STORAGE_LABELS[b.current.storage_type]}, until {formatDisplayDate(b.current.end_date)}</span>
                    </button>
                  ) : (
                    <p className="text-sm text-brand-muted">No one is using this bay.</p>
                  )}
                  {b.upcoming.length > 0 && (
                    <ul className="mt-3 border-t border-line pt-3 text-sm">
                      {b.upcoming.map((u) => <li key={u.reference_code}><button type="button" className="text-left hover:underline" onClick={() => show(u)}>Next: {u.business_name || u.full_name}, {leaseLabel(u)}</button></li>)}
                    </ul>
                  )}
                </Card>
              ))}
            </div>
          )}
        </Loaded>
      </div>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs label="Show" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={FILTERS} />
        <SearchBox label="Search storage" placeholder="Name, reference, email" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
      </div>
      <Card flush>
        <Loaded state={list}>
          {(d) =>
            d.items.length ? (
              <>
                <DataTable<StorageBooking>
                  caption="Storage bookings"
                  rows={d.items}
                  rowKey={(s) => s.reference_code}
                  onOpen={show}
                  columns={[
                    { header: 'Customer', cell: (s) => s.business_name || s.full_name },
                    { header: 'Space', cell: (s) => `${STORAGE_LABELS[s.storage_type]}, bay ${s.bay_number}` },
                    { header: 'Dates', cell: leaseLabel },
                    { header: 'Status', cell: (s) => { const x = bookingStatus(s); return <Badge tone={x.tone}>{x.label}</Badge>; } },
                    { header: 'Total', right: true, cell: (s) => formatMoney(s.total_price) },
                  ]}
                />
                <Pager page={d.page} pages={d.pages} total={d.total} noun="booking" onPage={setPage} />
              </>
            ) : (
              <Empty title={term ? 'No storage bookings match that search' : 'Nothing here'} />
            )
          }
        </Loaded>
      </Card>
      {open && <StoragePanel key={open} reference={open} onClose={() => go('admin/storage')} />}
    </>
  );
};

const StoragePanel: React.FC<{ reference: string; onClose: () => void }> = ({ reference, onClose }) => {
  const { can, isSuper, changed } = useStaff();
  const { confirm, toast } = useFeedback();
  const emailNote = useEmailNote();
  const [paying, setPaying] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const state = useLoad(async () => {
    const found = (await api.staffStorage({ search: reference })).items.find((s) => s.reference_code === reference);
    if (!found) throw new Error('Storage booking not found.');
    return found;
  }, [reference]);
  const s = state.data;
  const saved = (x: StorageBooking) => {
    state.setData(x);
    changed();
  };
  const end = (status: 'rejected' | 'cancelled') =>
    confirm({
      title: status === 'rejected' ? 'Decline this request?' : 'Cancel this storage booking?',
      body: <>The bay becomes available again. {s!.payment_status === 'paid' && 'It has been paid, so a refund will be due. '}{emailNote}</>,
      input: { label: 'Reason', hint: 'The customer sees this.' },
      confirm: status === 'rejected' ? 'Decline request' : 'Cancel booking',
      danger: true,
      run: async (reason) => saved(await api.staffUpdateStorage(reference, { status, reason })),
      done: status === 'rejected' ? 'Request declined.' : 'Storage booking cancelled.',
    });
  const active = s && isActive(s);
  const badge = s && bookingStatus(s);
  return (
    <Dialog
      side
      title={reference}
      onClose={onClose}
      dirty={notes !== null && notes !== (s?.admin_notes || '')}
      footer={
        active ? (
          <>
            <Button variant="ghost" className="mr-auto text-red-700 hover:bg-red-50" onClick={() => end(s.status === 'pending' ? 'rejected' : 'cancelled')}>{s.status === 'pending' ? 'Decline' : 'Cancel booking'}</Button>
            {s.payment_status === 'unpaid' && can('payments') && (s.status === 'approved' || s.payment_notified_at) && <Button variant={s.status === 'pending' ? 'secondary' : 'primary'} onClick={() => setPaying(true)}>Record payment</Button>}
            {s.status === 'pending' && (
              <Button
                onClick={() =>
                  confirm({ title: 'Approve this storage request?', body: <>An invoice for {formatMoney(s.amount_payable)} is issued. {emailNote}</>, confirm: 'Approve', run: async () => saved(await api.staffUpdateStorage(reference, { status: 'approved' })), done: 'Storage approved.' })
                }
              >
                Approve
              </Button>
            )}
            {s.status === 'confirmed' && (
              <Button variant="secondary" onClick={() => confirm({ title: 'Mark as finished?', body: 'Use this once the customer has moved out and the bay has been checked. The bay becomes available again.', confirm: 'Mark finished', run: async () => saved(await api.staffUpdateStorage(reference, { status: 'completed' })), done: 'Storage finished.' })}>
                Mark finished
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      <Loaded state={state} rows={7}>
        {(x) => (
          <div className="space-y-6">
            <div>
              <Badge tone={badge!.tone}>{badge!.label}</Badge>
              <p className="mt-3 text-lg font-semibold">{STORAGE_LABELS[x.storage_type]}, bay {x.bay_number}</p>
              <p className="text-sm text-brand-muted">{leaseLabel(x)} ({x.duration_days} day{x.duration_days === 1 ? '' : 's'})</p>
            </div>
            {x.payment_notified_at && x.payment_status === 'unpaid' && active && <Alert title="The customer says they have paid">{formatDateTime(x.payment_notified_at)}{x.payment_notified_reference ? `, reference “${x.payment_notified_reference}”` : ''}. Check the bank account before recording it.</Alert>}
            {x.refund_due && <Alert tone="warning" title="A refund is due">{isSuper ? <a className="underline" href={`#admin/finance?ref=${x.reference_code}`}>Open the invoice to refund it</a> : 'A super admin records refunds under Invoices and bonds.'}</Alert>}
            {x.status_reason && <Alert title="Reason given">{x.status_reason}</Alert>}
            <section>
              <h3 className="mb-1 font-semibold">Customer</h3>
              <p>{x.full_name}{x.business_name && <span className="text-brand-muted"> · {x.business_name}</span>}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                <a className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 hover:bg-brand-mint" href={`tel:${x.phone.replace(/[^+\d]/g, '')}`}><Phone className="h-4 w-4" aria-hidden /> {x.phone}</a>
                <a className="inline-flex min-h-10 items-center gap-2 break-all rounded-lg border border-line px-3 hover:bg-brand-mint" href={`mailto:${x.email}`}><Mail className="h-4 w-4 shrink-0" aria-hidden /> {x.email}</a>
              </div>
            </section>
            {x.special_requirements && <section><h3 className="mb-1 font-semibold">Customer's notes</h3><p className="whitespace-pre-wrap text-sm">{x.special_requirements}</p></section>}
            <section>
              <h3 className="mb-1 font-semibold">Payment</h3>
              <Details items={[['Storage (inc GST)', formatMoney(x.total_price)], ['Refundable bond', formatMoney(x.security_deposit)], ['Total to pay', formatMoney(x.amount_payable)], ['Paid', x.paid_at ? `${formatDateTime(x.paid_at)}, ${x.payment_method}` : ''], ['Payment reference', x.payment_reference], ['Door code', x.access_code]]} />
            </section>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  saved(await api.staffUpdateStorage(reference, { admin_notes: notes ?? '' }));
                  setNotes(null);
                  toast('Notes saved.');
                } catch (err) {
                  toast(errorText(err), 'error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <TextArea label="Staff notes" hint="Only staff can see these." value={notes ?? x.admin_notes ?? ''} onChange={setNotes} maxLength={2000} />
              {notes !== null && notes !== (x.admin_notes || '') && <Button type="submit" size="sm" className="mt-2" busy={busy}>Save notes</Button>}
            </form>
          </div>
        )}
      </Loaded>
      {paying && s && <PaymentDialog title="Record payment" amount={s.amount_payable || 0} bond={s.security_deposit} claimedReference={s.payment_notified_reference} onClose={() => setPaying(false)} save={async (p) => saved(await api.staffUpdateStorage(reference, { payment_status: 'paid', ...p }))} />}
    </Dialog>
  );
};
