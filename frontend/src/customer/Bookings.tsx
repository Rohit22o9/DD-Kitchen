import React, { useId, useState } from 'react';
import { Copy, Repeat } from 'lucide-react';
import { api, addDaysToDate, formatDateTime, formatDisplayDate, formatMoney, perthToday } from '../services/api';
import type { Booking, SlotCheckResult, StorageBooking } from '../types';
import { bookingStatus, INTENDED_USES, isActive, leaseLabel, shiftLabel, STORAGE_LABELS } from '../lib/booking';
import { go, useRoute } from '../lib/route';
import { Alert, Badge, Button, buttonClass, Card, Checkbox, DataTable, Details, Dialog, Empty, errorText, Loaded, PageHeader, SelectField, Tabs, TextField, useFeedback } from '../ui';
import { SlotPicker, type Slot } from '../components/SlotPicker';
import { copyText } from '../lib/copy';
import { useSession } from '../session';
import { splitByDate, useCustomer } from './data';

type Item = { kind: 'kitchen'; b: Booking } | { kind: 'storage'; b: StorageBooking };
const when = (i: Item) => (i.kind === 'kitchen' ? shiftLabel(i.b) : leaseLabel(i.b));
const title = (i: Item) => (i.kind === 'kitchen' ? 'Kitchen' : `${STORAGE_LABELS[i.b.storage_type]} storage`);

export const Bookings: React.FC = () => {
  const state = useCustomer();
  const { params } = useRoute();
  const ref = params.get('ref');
  const [show, setShow] = useState<'live' | 'past'>('live');
  const [repeating, setRepeating] = useState(false);
  const items: Item[] = [...(state.data?.bookings || []).map((b) => ({ kind: 'kitchen' as const, b })), ...(state.data?.storage || []).map((b) => ({ kind: 'storage' as const, b }))];
  const wrapped = items.map((i) => ({ ...i, status: i.b.status }));
  const split = splitByDate(wrapped, (i) => (i.kind === 'kitchen' ? `${i.b.booking_date} ${i.b.start_time}` : i.b.start_date));
  const open = items.find((i) => i.b.reference_code === ref);
  return (
    <>
      <PageHeader title="Bookings" actions={<><Button variant="secondary" onClick={() => setRepeating(true)}><Repeat className="h-4 w-4" aria-hidden /> Repeat a shift</Button><a href="#book" className={buttonClass('accent')}>Book the kitchen</a></>} />
      <div className="mb-4"><Tabs label="Show" value={show} onChange={setShow} items={[{ value: 'live', label: 'Current and upcoming', count: split.live.length }, { value: 'past', label: 'Past and cancelled', count: split.past.length }]} /></div>
      <Card flush>
        <Loaded state={state}>
          {() => split[show].length ? (
            <DataTable<Item>
              caption="Your bookings"
              rows={split[show]}
              rowKey={(i) => i.b.reference_code}
              onOpen={(i) => go(`customer/bookings?ref=${i.b.reference_code}`)}
              columns={[
                { header: 'When', cell: when },
                { header: 'What', cell: title },
                { header: 'Status', cell: (i) => { const s = bookingStatus(i.b); return <Badge tone={s.tone}>{s.label}</Badge>; } },
                { header: 'Total inc GST', right: true, cell: (i) => formatMoney(i.b.total_price) },
                { header: 'Reference', cell: (i) => <span className="whitespace-nowrap">{i.b.reference_code}</span> },
              ]}
            />
          ) : <Empty title={show === 'live' ? 'No current bookings' : 'No past bookings'} />}
        </Loaded>
      </Card>
      {ref && state.data && (open ? <BookingDialog key={ref} item={open} onClose={() => go('customer/bookings')} onChanged={state.reload} /> : <Dialog title={ref} size="sm" onClose={() => go('customer/bookings')}><Alert tone="error">We can't find this booking in your account. You may have booked with a different email.</Alert></Dialog>)}
      {repeating && <RepeatDialog onClose={() => setRepeating(false)} onBooked={state.reload} />}
    </>
  );
};

const NEXT: Record<string, string> = { pending: 'We are checking your request. You will get an invoice once it is approved.', confirmed: 'You are booked in.', expired: 'This was not paid in time, so the time was released. You are welcome to book again.' };

const BookingDialog: React.FC<{ item: Item; onClose: () => void; onChanged: () => void }> = ({ item, onClose, onChanged }) => {
  const { confirm } = useFeedback();
  const { b, kind } = item;
  const s = bookingStatus(b);
  const live = isActive(b);
  const canCancel = live && b.payment_status === 'unpaid' && b.status !== 'confirmed';
  const awaiting = b.status === 'approved' && b.payment_status === 'unpaid';
  return (
    <Dialog
      side
      title={title(item)}
      onClose={onClose}
      footer={live && (canCancel ? (
        <Button variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => confirm({ title: 'Cancel this booking?', body: `${when(item)} becomes available to others.`, confirm: 'Cancel booking', cancel: 'Keep it', danger: true, run: async () => { await (kind === 'kitchen' ? api.cancelBooking(b.reference_code) : api.cancelStorageBooking(b.reference_code)); onChanged(); }, done: 'Booking cancelled.' })}>Cancel booking</Button>
      ) : <a href={`#customer/help?ref=${b.reference_code}`} className={buttonClass('secondary')}>Change or cancel</a>)}
    >
      <div className="space-y-6">
        <div>
          <Badge tone={s.tone}>{s.label}</Badge>
          <p className="mt-3 text-lg font-semibold">{when(item)}</p>
          <p className="text-sm text-brand-muted">Reference {b.reference_code}</p>
          {NEXT[b.status] && <p className="mt-3 text-sm">{NEXT[b.status]}</p>}
          {b.status_reason && <Alert className="mt-3" title="Message from us">{b.status_reason}</Alert>}
          {b.refund_due && <Alert className="mt-3" title="A refund is due">We will transfer it to you and record it on your invoice.</Alert>}
        </div>
        {b.access_code && live && (
          <div className="rounded-lg border border-line bg-brand-mint p-4"><p className="text-sm">Door code</p><p className="text-3xl font-bold tabular-nums tracking-widest">{b.access_code}</p><p className="mt-1 text-sm text-brand-muted">Only share it with your own team. Please read the <a className="underline" href="#customer/guidelines">kitchen guide</a> before you arrive.</p></div>
        )}
        {awaiting && <Pay item={item} onChanged={onChanged} />}
        <section>
          <h3 className="mb-1 font-semibold">Price</h3>
          <Details items={[['Total inc GST', formatMoney(b.total_price)], ['GST included', formatMoney(b.gst)], ['Refundable bond', b.security_deposit ? formatMoney(b.security_deposit) : ''], ['Total with bond', formatMoney(b.amount_payable)], ['Paid', b.paid_at ? formatDateTime(b.paid_at) : '']]} />
          {(b.status === 'approved' || b.payment_status !== 'unpaid') && <p className="mt-2 text-sm"><a className="font-semibold text-brand-forest underline" href={`#customer/invoices?booking=${b.reference_code}`}>View the invoice</a></p>}
        </section>
        <section>
          <h3 className="mb-1 font-semibold">Details</h3>
          <Details items={item.kind === 'kitchen' ? [['What you are making', item.b.intended_use], ['People on shift', item.b.team_size], ['Equipment', item.b.equipment_requirements], ['Notes', item.b.additional_notes], ['Requested', formatDateTime(b.created_at)]] : [['Bay', item.b.bay_number], ['Notes', item.b.special_requirements], ['Requested', formatDateTime(b.created_at)]]} />
        </section>
      </div>
    </Dialog>
  );
};

const Pay: React.FC<{ item: Item; onChanged: () => void }> = ({ item, onChanged }) => {
  const { config } = useSession();
  const { toast } = useFeedback();
  const { b, kind } = item;
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const p = config?.payment_details;
  const copy = (label: string, value: string) => <span className="inline-flex items-center gap-1">{value}<button type="button" aria-label={`Copy ${label}`} className="rounded p-1.5 text-brand-muted hover:bg-brand-mint" onClick={() => copyText(value).then(() => toast(`${label} copied.`), () => toast('Could not copy. Please select it instead.', 'error'))}><Copy className="h-4 w-4" aria-hidden /></button></span>;
  return (
    <section className="rounded-lg border border-line p-4">
      <h3 className="font-semibold">Pay {formatMoney(b.amount_payable)}</h3>
      {b.hold_expires_at && <p className="mt-1 text-sm text-brand-muted">Please pay by {formatDateTime(b.hold_expires_at)}, or the time may be released.</p>}
      {p ? (
        <div className="mt-3"><Details items={[['PayID', p.payid && copy('PayID', p.payid)], ['Account name', p.account_name], ['Bank', p.bank_name], ['BSB', p.bsb && copy('BSB', p.bsb)], ['Account number', p.account_number && copy('Account number', p.account_number)], ['Use this reference', copy('Reference', b.reference_code)]]} /></div>
      ) : <Alert className="mt-3">Contact us for payment details: {config?.kitchen_phone} or {config?.kitchen_email}.</Alert>}
      {b.payment_notified_at ? (
        <Alert className="mt-4" title="Thanks for letting us know">You told us on {formatDateTime(b.payment_notified_at)}. We will confirm your booking once the money arrives in our account.</Alert>
      ) : (
        <form
          className="mt-4 space-y-3 border-t border-line pt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api.notePaymentSent(kind, b.reference_code, reference.trim());
              toast('Thanks. We will check for your payment.');
              onChanged();
            } catch (err) {
              toast(errorText(err), 'error');
              setBusy(false);
            }
          }}
        >
          <TextField label="Already paid? Your transfer reference" optional maxLength={120} value={reference} onChange={setReference} />
          <Button type="submit" size="sm" busy={busy}>I have paid</Button>
        </form>
      )}
    </section>
  );
};

/** The same shift every week or fortnight. Each date is its own booking and invoice. */
const RepeatDialog: React.FC<{ onClose: () => void; onBooked: () => void }> = ({ onClose, onBooked }) => {
  const { user, config } = useSession();
  const [slot, setSlot] = useState<Slot>({ date: addDaysToDate(perthToday(), 1), time: '09:00', hours: 4 });
  const [check, setCheck] = useState<SlotCheckResult | null>(null);
  const [frequency, setFrequency] = useState<'weekly' | 'fortnightly'>('weekly');
  const [times, setTimes] = useState('4');
  const [use, setUse] = useState(INTENDED_USES[0]);
  const [phone, setPhone] = useState(user?.phone || '');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.createRecurring>> | null>(null);
  const id = useId();
  if (result)
    return (
      <Dialog title="Repeat a shift" onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
        <div className="space-y-4">
          {result.created.length > 0 && <Alert tone="success" title={`${result.created.length} request${result.created.length === 1 ? '' : 's'} sent`}><ul>{result.created.map((b) => <li key={b.reference_code}>{shiftLabel(b)}</li>)}</ul></Alert>}
          {result.skipped.length > 0 && <Alert tone="warning" title="These dates were not booked"><ul>{result.skipped.map((s) => <li key={s.booking_date}>{formatDisplayDate(s.booking_date)}: {s.reason}</li>)}</ul></Alert>}
          <p className="text-sm text-brand-muted">We will check each date and send a separate invoice for it.</p>
        </div>
      </Dialog>
    );
  const last = addDaysToDate(slot.date || perthToday(), (Number(times) - 1) * (frequency === 'weekly' ? 7 : 14));
  return (
    <Dialog title="Repeat a shift" onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" form={id} busy={busy} disabled={!slot.date}>Request {times} shifts</Button></>}>
      <form
        id={id}
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            setResult(await api.createRecurring({ booking_date: slot.date, start_time: slot.time, duration_hours: slot.hours, frequency, occurrences: Number(times), phone, intended_use: use }));
            onBooked();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <p className="text-sm font-medium">First shift</p>
        <SlotPicker config={config} slot={slot} onChange={setSlot} onCheck={setCheck} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Repeat" value={frequency} onChange={(v) => setFrequency(v as 'weekly' | 'fortnightly')} options={[{ value: 'weekly', label: 'Every week' }, { value: 'fortnightly', label: 'Every two weeks' }]} />
          <SelectField label="Number of shifts" value={times} onChange={setTimes} options={Array.from({ length: 11 }, (_, i) => ({ value: String(i + 2), label: String(i + 2) }))} hint={`Last one on ${formatDisplayDate(last)}`} />
          <SelectField label="What are you making?" value={use} onChange={setUse} options={INTENDED_USES.map((u) => ({ value: u, label: u }))} />
          <TextField label="Phone" type="tel" required minLength={8} maxLength={32} value={phone} onChange={setPhone} />
        </div>
        {check && <p className="text-sm">Each shift: {formatMoney(check.quote.total_price)} inc GST{check.quote.security_deposit ? `, plus a ${formatMoney(check.quote.security_deposit)} refundable bond` : ''}. Dates that are already taken are skipped.</p>}
        <Checkbox required checked={terms} onChange={setTerms}>I agree to the <a href="#terms" target="_blank" rel="noopener" className="font-semibold underline">Terms and Conditions</a>.</Checkbox>
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};
