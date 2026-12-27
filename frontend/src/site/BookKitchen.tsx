import React, { useEffect, useId, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api, formatDisplayDate, formatDisplayTime, formatMoney } from '../services/api';
import type { Booking, SlotCheckResult } from '../types';
import { durations, hoursLabel, INTENDED_USES, shiftLabel, startTimes } from '../lib/booking';
import { Alert, Button, buttonClass, Card, Checkbox, Details, errorText, SelectField, TextArea, TextField, useFeedback } from '../ui';
import type { Slot } from '../components/SlotPicker';
import { useSession } from '../session';
import { AvailabilityCalendar } from './AvailabilityCalendar';

export const BookKitchen: React.FC<{ slot: Slot; setSlot: (s: Slot) => void }> = ({ slot, setSlot }) => {
  const { config, user, openAuth } = useSession();
  const [check, setCheck] = useState<SlotCheckResult | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [step, setStep] = useState<'time' | 'details'>('time');
  const [booked, setBooked] = useState<Booking | null>(null);

  useEffect(() => {
    let active = true;
    setCheck(null);
    setCheckError(null);
    if (!slot.date) return;
    const t = setTimeout(() => {
      api.checkSlot(slot.date, slot.time, slot.hours).then((r) => active && setCheck(r)).catch((e) => active && setCheckError(errorText(e)));
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [slot.date, slot.time, slot.hours, retry]);
  // A new time chosen elsewhere on the page goes back to the first step.
  useEffect(() => setStep('time'), [slot.date, slot.time, slot.hours]);

  if (booked)
    return (
      <Card className="mx-auto max-w-2xl">
        <div role="status" className="text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-green-700" aria-hidden />
          <h3 className="mt-3 text-xl font-bold">Request sent</h3>
          <p className="mt-1 text-brand-muted">Your reference is <strong className="text-brand-dark">{booked.reference_code}</strong></p>
          <p className="mt-4 font-medium">{shiftLabel(booked)}</p>
          <p className="mx-auto mt-3 max-w-md text-sm text-brand-muted">
            This is not confirmed yet. We will check your request and issue an invoice. {config?.email_enabled ? 'We will email you when it is approved.' : 'Check your account for our reply.'}
            {booked.hold_expires_at && config?.booking_hold_hours ? ` The time is held for ${config.booking_hold_hours} hours, or until the shift starts if that is sooner.` : ''}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <a href={`#customer/bookings?ref=${booked.reference_code}`} className={buttonClass()}>View my booking</a>
            <Button variant="secondary" onClick={() => { setBooked(null); setStep('time'); setSlot({ ...slot, date: '' }); }}>Book another time</Button>
          </div>
        </div>
      </Card>
    );

  const summary = slot.date && (
    <Card title="Your booking" className="self-start lg:sticky lg:top-24">
      <p className="font-semibold">{formatDisplayDate(slot.date)}</p>
      <p className="text-sm text-brand-muted">{formatDisplayTime(slot.time)}, {hoursLabel(slot.hours)}{check?.end_time ? `, ends ${formatDisplayTime(check.end_time)}${check.end_date && check.end_date !== slot.date ? ' the next day' : ''}` : ''}</p>
      <div aria-live="polite" className="mt-4">
        {checkError ? (
          <Alert tone="error">{checkError} <button type="button" className="font-semibold underline" onClick={() => setRetry(retry + 1)}>Try again</button></Alert>
        ) : !check ? (
          <p className="text-sm text-brand-muted">Checking the calendar…</p>
        ) : check.available ? (
          <>
            <Details items={[['Kitchen hire', formatMoney(check.quote.base_price)], ['Cleaning fee', check.quote.cleaning_fee ? formatMoney(check.quote.cleaning_fee) : ''], ['GST', formatMoney(check.quote.gst)], ['Total inc GST', formatMoney(check.quote.total_price)], ['Refundable bond', check.quote.security_deposit ? formatMoney(check.quote.security_deposit) : '']]} />
            <p className="mt-2 flex justify-between border-t border-line pt-3 font-bold"><span>To pay once approved</span><span>{formatMoney(check.quote.amount_payable)}</span></p>
          </>
        ) : (
          <Alert tone="warning" title="That time is not available">{check.reason}</Alert>
        )}
      </div>
      {step === 'time' && (
        <Button
          variant="accent"
          size="lg"
          className="mt-5 w-full"
          disabled={!check?.available}
          onClick={() => (user ? setStep('details') : openAuth('login', { reason: 'Sign in to request this time. We will keep your choice.', then: () => setStep('details') }))}
        >
          Continue
        </Button>
      )}
      {step === 'time' && <p className="mt-2 text-center text-xs text-brand-muted">Nothing to pay now.</p>}
    </Card>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
      {step === 'time' || !user ? (
        <Card title="Choose a time">
          <AvailabilityCalendar value={slot.date} onChange={(date) => setSlot({ ...slot, date })} />
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-5">
            <SelectField label="Start time" hint="Perth time" value={slot.time} onChange={(time) => setSlot({ ...slot, time })} options={startTimes(config).map((t) => ({ value: t, label: formatDisplayTime(t) }))} />
            <SelectField label="Length" value={String(slot.hours)} onChange={(h) => setSlot({ ...slot, hours: Number(h) })} options={durations(config).map((h) => ({ value: String(h), label: hoursLabel(h) }))} />
          </div>
        </Card>
      ) : (
        <DetailsForm slot={slot} canSubmit={Boolean(check?.available)} onBack={() => setStep('time')} onBooked={setBooked} onConflict={() => setRetry(retry + 1)} />
      )}
      {summary || <Card className="self-start"><p className="text-sm text-brand-muted">Pick a date to see the price.</p></Card>}
    </div>
  );
};

const DetailsForm: React.FC<{ slot: Slot; canSubmit: boolean; onBack: () => void; onBooked: (b: Booking) => void; onConflict: () => void }> = ({ slot, canSubmit, onBack, onBooked, onConflict }) => {
  const { user, config } = useSession();
  const [f, setF] = useState({ phone: user?.phone || '', intended_use: INTENDED_USES[0], team_size: '1', equipment_requirements: '', additional_notes: '' });
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const id = useId();
  if (config?.email_verification_required && !user?.email_verified) return <Card title="Confirm your email first"><VerifyEmail /><Button variant="secondary" className="mt-4" onClick={onBack}>Back</Button></Card>;
  return (
    <Card title="About your shift">
      <form
        id={id}
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            onBooked(await api.createBooking({ full_name: user!.full_name, business_name: user!.business_name, abn: user!.abn, email: user!.email, phone: f.phone, booking_date: slot.date, start_time: slot.time, duration_hours: slot.hours, intended_use: f.intended_use, team_size: Number(f.team_size), equipment_requirements: f.equipment_requirements, additional_notes: f.additional_notes }));
          } catch (err) {
            setError(errorText(err));
            onConflict();
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-brand-muted">Booking as {user!.full_name}{user!.business_name ? `, ${user!.business_name}` : ''} ({user!.email})</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Phone" type="tel" autoComplete="tel" required minLength={8} maxLength={32} value={f.phone} onChange={set('phone')} />
          <TextField label="People on shift" type="number" min={1} max={50} required value={f.team_size} onChange={set('team_size')} />
        </div>
        <SelectField label="What are you making?" value={f.intended_use} onChange={set('intended_use')} options={INTENDED_USES.map((u) => ({ value: u, label: u }))} />
        <TextField label="Equipment you need" optional maxLength={500} value={f.equipment_requirements} onChange={set('equipment_requirements')} placeholder="Convection oven, 20 L mixer" />
        <TextArea label="Anything else?" optional maxLength={2000} value={f.additional_notes} onChange={set('additional_notes')} />
        <Checkbox required checked={terms} onChange={setTerms}>I agree to the <a href="#terms" target="_blank" rel="noopener" className="font-semibold underline">Terms and Conditions</a>.</Checkbox>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <Button variant="secondary" onClick={onBack}>Change time</Button>
          <Button type="submit" variant="accent" busy={busy} disabled={!canSubmit}>Send request</Button>
        </div>
      </form>
    </Card>
  );
};

/** Shown wherever booking needs a confirmed email address. */
export const VerifyEmail: React.FC = () => {
  const { user, setUser } = useSession();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <p>We sent a link to {user?.email}. Open it to confirm your address, then come back here.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={async () => { const u = await api.refreshCurrentUser(); setUser(u); if (u && !u.email_verified) toast('Not confirmed yet. Open the link in the email first.', 'error'); }}>I've confirmed it</Button>
        <Button size="sm" variant="secondary" busy={busy} onClick={async () => { setBusy(true); try { toast((await api.resendVerification()).message); } catch (e) { toast(errorText(e), 'error'); } finally { setBusy(false); } }}>Send it again</Button>
      </div>
    </div>
  );
};
