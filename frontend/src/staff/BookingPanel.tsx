import React, { useId, useState } from 'react';
import { Mail, Phone } from 'lucide-react';
import { api, formatDateTime, formatMoney } from '../services/api';
import type { Booking, BookingChanges, SlotCheckResult } from '../types';
import { bookingStatus, hoursLabel, isActive, INTENDED_USES, shiftLabel } from '../lib/booking';
import { useLoad } from '../lib/useLoad';
import { Alert, Badge, Button, Details, Dialog, errorText, Loaded, SelectField, TextArea, TextField, useFeedback } from '../ui';
import { useStaff } from './context';
import { useEmailNote, PaymentDialog, SlotPicker, type Slot } from './shared';

/** Everything staff can do with one kitchen booking, in one place. */
export const BookingPanel: React.FC<{ reference: string; onClose: () => void }> = ({ reference, onClose }) => {
  const { can, isSuper, changed, config } = useStaff();
  const { confirm, toast } = useFeedback();
  const emailNote = useEmailNote();
  const state = useLoad(() => api.staffBooking(reference), [reference]);
  const [dialog, setDialog] = useState<'pay' | 'edit' | 'code' | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);

  const saved = (b: Booking) => {
    state.setData(b);
    changed();
  };
  const b = state.data;

  const approve = () =>
    confirm({
      title: 'Approve this booking?',
      body: <>An invoice for {formatMoney(b!.amount_payable)} is issued and the time stays held until it is paid. {emailNote}</>,
      confirm: 'Approve',
      run: async () => saved(await api.staffUpdateBooking(reference, { status: 'approved' })),
      done: 'Booking approved.',
    });
  const end = (status: 'rejected' | 'cancelled') =>
    confirm({
      title: status === 'rejected' ? 'Decline this booking?' : 'Cancel this booking?',
      body: (
        <>
          The time becomes available again.{' '}
          {b!.payment_status === 'paid' && <strong className="text-brand-dark">It has been paid, so a refund will be due. A super admin records the refund. </strong>}
          {emailNote}
        </>
      ),
      input: { label: 'Reason', hint: 'The customer sees this.' },
      confirm: status === 'rejected' ? 'Decline booking' : 'Cancel booking',
      danger: true,
      run: async (reason) => saved(await api.staffUpdateBooking(reference, { status, reason })),
      done: status === 'rejected' ? 'Booking declined.' : 'Booking cancelled.',
    });
  const complete = () =>
    confirm({
      title: 'Mark as completed?',
      body: 'Use this once the shift is finished and the kitchen has been checked. The bond can then be settled.',
      confirm: 'Mark completed',
      run: async () => saved(await api.staffUpdateBooking(reference, { status: 'completed' })),
      done: 'Booking completed.',
    });
  const remove = () =>
    confirm({
      title: 'Delete this record?',
      body: 'This permanently removes the booking. It has no invoice or payment, so nothing else depends on it. This cannot be undone.',
      confirm: 'Delete permanently',
      danger: true,
      run: async () => {
        await api.staffDeleteBooking(reference);
        changed();
        onClose();
      },
      done: 'Booking deleted.',
    });

  const active = b && isActive(b);
  const started = b?.start_at ? new Date(b.start_at) <= new Date() : false;
  const status = b && bookingStatus(b);
  return (
    <Dialog
      side
      title={reference}
      onClose={onClose}
      dirty={notes !== null && notes !== (b?.admin_notes || '')}
      footer={
        active ? (
          <>
            {b.status !== 'pending' && <Button variant="ghost" className="mr-auto text-red-700 hover:bg-red-50" onClick={() => end('cancelled')}>Cancel booking</Button>}
            {b.status === 'pending' && <Button variant="ghost" className="mr-auto text-red-700 hover:bg-red-50" onClick={() => end('rejected')}>Decline</Button>}
            {!started && <Button variant="secondary" onClick={() => setDialog('edit')}>Change</Button>}
            {b.payment_status === 'unpaid' && can('payments') && (b.status === 'approved' || b.payment_notified_at) && (
              <Button variant={b.status === 'pending' ? 'secondary' : 'primary'} onClick={() => setDialog('pay')}>Record payment</Button>
            )}
            {b.status === 'pending' && <Button onClick={approve}>Approve</Button>}
            {b.status === 'confirmed' && started && <Button onClick={complete}>Mark completed</Button>}
          </>
        ) : b && !b.has_invoice && b.payment_status === 'unpaid' ? (
          <Button variant="ghost" className="text-red-700 hover:bg-red-50" onClick={remove}>Delete record</Button>
        ) : undefined
      }
    >
      <Loaded state={state} rows={8}>
        {(bk) => (
          <div className="space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={status!.tone}>{status!.label}</Badge>
                {bk.series_id && <Badge>Repeat booking</Badge>}
                {bk.booked_by_staff && <Badge>Booked by staff</Badge>}
              </div>
              <p className="mt-3 text-lg font-semibold">{shiftLabel(bk)}</p>
              <p className="text-sm text-brand-muted">{hoursLabel(bk.duration_hours)} · {bk.intended_use} · {bk.team_size} {bk.team_size === 1 ? 'person' : 'people'}</p>
            </div>

            {bk.payment_notified_at && bk.payment_status === 'unpaid' && active && (
              <Alert title="The customer says they have paid">
                {formatDateTime(bk.payment_notified_at)}{bk.payment_notified_reference ? `, reference “${bk.payment_notified_reference}”` : ''}. Check the bank account before recording it.
              </Alert>
            )}
            {bk.refund_due && (
              <Alert tone="warning" title="A refund is due">
                {isSuper ? <a className="underline" href={`#admin/finance?ref=${bk.reference_code}`}>Open the invoice to refund it</a> : 'A super admin records refunds under Invoices and bonds.'}
              </Alert>
            )}
            {bk.status_reason && <Alert title="Reason given">{bk.status_reason}</Alert>}

            <section>
              <h3 className="mb-1 font-semibold">Customer</h3>
              <p>{bk.full_name}{bk.business_name && <span className="text-brand-muted"> · {bk.business_name}</span>}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm hover:bg-brand-mint" href={`tel:${bk.phone.replace(/[^+\d]/g, '')}`}><Phone className="h-4 w-4" aria-hidden /> {bk.phone}</a>
                <a className="inline-flex min-h-10 items-center gap-2 break-all rounded-lg border border-line px-3 text-sm hover:bg-brand-mint" href={`mailto:${bk.email}`}><Mail className="h-4 w-4 shrink-0" aria-hidden /> {bk.email}</a>
              </div>
              {bk.user_id && can('customers') && <a className="mt-2 inline-block text-sm text-brand-forest underline" href={`#admin/customers?id=${bk.user_id}`}>View customer and documents</a>}
            </section>

            {(bk.additional_notes || bk.equipment_requirements) && (
              <section>
                <h3 className="mb-1 font-semibold">Customer's notes</h3>
                <p className="whitespace-pre-wrap text-sm">{[bk.equipment_requirements, bk.additional_notes].filter(Boolean).join('\n')}</p>
              </section>
            )}

            <section>
              <h3 className="mb-1 font-semibold">Payment</h3>
              <Details
                items={[
                  ['Hire', formatMoney(bk.base_price)],
                  ['Cleaning', bk.cleaning_fee ? formatMoney(bk.cleaning_fee) : ''],
                  ['GST', formatMoney(bk.gst)],
                  ['Refundable bond', bk.security_deposit ? formatMoney(bk.security_deposit) : ''],
                  ['Total to pay', formatMoney(bk.amount_payable)],
                  ['Paid', bk.paid_at ? `${formatDateTime(bk.paid_at)}, ${bk.payment_method || 'method not recorded'}` : ''],
                  ['Payment reference', bk.payment_reference],
                  ['Held until', bk.payment_status === 'unpaid' && active && bk.hold_expires_at ? formatDateTime(bk.hold_expires_at) : ''],
                ]}
              />
              {isSuper && bk.has_invoice && <a className="mt-1 inline-block text-sm text-brand-forest underline" href={`#admin/finance?ref=${bk.reference_code}`}>View invoice</a>}
            </section>

            {bk.access_code && (
              <section className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Door code</h3>
                  <p className="font-mono text-lg">{bk.access_code}</p>
                </div>
                {active && <Button size="sm" variant="secondary" onClick={() => setDialog('code')}>Change code</Button>}
              </section>
            )}

            <section>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingNotes(true);
                  try {
                    saved(await api.staffUpdateBooking(reference, { admin_notes: notes ?? '' }));
                    setNotes(null);
                    toast('Notes saved.');
                  } catch (err) {
                    toast(errorText(err), 'error');
                  } finally {
                    setSavingNotes(false);
                  }
                }}
              >
                <TextArea label="Staff notes" hint="Only staff can see these." value={notes ?? bk.admin_notes ?? ''} onChange={setNotes} maxLength={2000} />
                {notes !== null && notes !== (bk.admin_notes || '') && <Button type="submit" size="sm" className="mt-2" busy={savingNotes}>Save notes</Button>}
              </form>
            </section>
            <p className="text-xs text-brand-muted">Requested {formatDateTime(bk.created_at)}</p>
          </div>
        )}
      </Loaded>

      {dialog === 'pay' && b && (
        <PaymentDialog
          title="Record payment"
          amount={b.amount_payable || 0}
          bond={b.security_deposit}
          claimedReference={b.payment_notified_reference}
          onClose={() => setDialog(null)}
          save={async (p) => saved(await api.staffUpdateBooking(reference, { payment_status: 'paid', ...p }))}
        />
      )}
      {dialog === 'edit' && b && <EditBooking booking={b} config={config} onClose={() => setDialog(null)} onSaved={saved} />}
      {dialog === 'code' && b && <DoorCode reference={reference} current={b.access_code || ''} onClose={() => setDialog(null)} onSaved={saved} />}
    </Dialog>
  );
};

const DoorCode: React.FC<{ reference: string; current: string; onClose: () => void; onSaved: (b: Booking) => void }> = ({ reference, current, onClose, onSaved }) => {
  const { toast } = useFeedback();
  const [code, setCode] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const id = useId();
  return (
    <Dialog title="Change door code" size="sm" onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" form={id} busy={busy}>Save code</Button></>}>
      <form
        id={id}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(undefined);
          try {
            onSaved(await api.staffUpdateBooking(reference, { access_code: code.trim() }));
            toast('Door code changed.');
            onClose();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <TextField label="Code" required inputMode="numeric" pattern="\d{4,8}#?" value={code} onChange={setCode} error={error} hint="4 to 8 digits. The keypad is not connected to this system, so set the same code on the door as well." />
      </form>
    </Dialog>
  );
};

const EditBooking: React.FC<{ booking: Booking; config: ReturnType<typeof useStaff>['config']; onClose: () => void; onSaved: (b: Booking) => void }> = ({ booking: b, config, onClose, onSaved }) => {
  const { toast } = useFeedback();
  const emailNote = useEmailNote();
  const original: Slot = { date: b.booking_date, time: b.start_time, hours: b.duration_hours };
  const [slot, setSlot] = useState<Slot>(original);
  const [check, setCheck] = useState<SlotCheckResult | null>(null);
  const [form, setForm] = useState({ full_name: b.full_name, business_name: b.business_name || '', phone: b.phone, intended_use: b.intended_use, team_size: String(b.team_size), additional_notes: b.additional_notes || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const set = (k: keyof typeof form) => (v: string) => setForm({ ...form, [k]: v });
  const moved = slot.date !== original.date || slot.time !== original.time || slot.hours !== original.hours;
  const newPrice = slot.hours !== original.hours && check?.quote ? check.quote.total_price : null;

  const changes = (): BookingChanges => {
    const out: BookingChanges = {};
    if (slot.date !== original.date) out.booking_date = slot.date;
    if (slot.time !== original.time) out.start_time = slot.time;
    if (slot.hours !== original.hours) out.duration_hours = slot.hours;
    for (const k of ['full_name', 'business_name', 'phone', 'intended_use', 'additional_notes'] as const) if (form[k].trim() !== (b[k] || '')) out[k] = form[k].trim();
    if (Number(form.team_size) !== b.team_size) out.team_size = Number(form.team_size);
    return out;
  };
  const dirty = Object.keys(changes()).length > 0;

  return (
    <Dialog title={`Change ${b.reference_code}`} size="lg" onClose={onClose} dirty={dirty} footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" form={id} busy={busy} disabled={!dirty}>Save changes</Button></>}>
      <form
        id={id}
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            onSaved(await api.staffModifyBooking(b.reference_code, changes()));
            toast(moved ? 'Booking moved.' : 'Booking updated.');
            onClose();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <SlotPicker config={config} slot={slot} onChange={setSlot} onCheck={setCheck} ignore={{ ...original, reference: b.reference_code }} />
        {newPrice !== null && newPrice !== b.total_price && <Alert tone="warning">The price changes from {formatMoney(b.total_price)} to {formatMoney(newPrice)} inc GST, and a corrected invoice replaces any unpaid one.</Alert>}
        {moved && <p className="text-sm text-brand-muted">{emailNote}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Customer name" required value={form.full_name} onChange={set('full_name')} maxLength={120} />
          <TextField label="Business" optional value={form.business_name} onChange={set('business_name')} maxLength={160} />
          <TextField label="Phone" type="tel" required value={form.phone} onChange={set('phone')} maxLength={32} />
          <TextField label="People" type="number" min={1} max={50} required value={form.team_size} onChange={set('team_size')} />
          <SelectField label="Use" value={form.intended_use} onChange={set('intended_use')} options={[...new Set([form.intended_use, ...INTENDED_USES])].map((u) => ({ value: u, label: u }))} wrapClass="sm:col-span-2" />
          <TextArea label="Customer's notes" optional value={form.additional_notes} onChange={set('additional_notes')} maxLength={2000} wrapClass="sm:col-span-2" />
        </div>
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};
