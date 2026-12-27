import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { addDaysToDate, api, formatMoney, formatPrice, perthToday } from '../services/api';
import type { StorageAvailability, StorageBooking, StorageDurationType, StorageType } from '../types';
import { leaseLabel, STORAGE_LABELS } from '../lib/booking';
import { Alert, Button, buttonClass, Card, Checkbox, cn, Details, errorText, SelectField, TextArea, TextField } from '../ui';
import { useSession } from '../session';
import { VerifyEmail } from './BookKitchen';

const NOTES: Record<StorageType, string> = { cool_room: 'Chilled, for fresh produce and prepared food', freezer: 'For frozen stock', dry_storage: 'Shelving for dry goods and packaging' };
const TERM_DAYS: Record<string, number> = { daily: 1, weekly: 7, monthly: 30 };

export const BookStorage: React.FC = () => {
  const { config, user, openAuth } = useSession();
  const [type, setType] = useState<StorageType>('cool_room');
  const [term, setTerm] = useState<StorageDurationType>('monthly');
  const [start, setStart] = useState(addDaysToDate(perthToday(), 1));
  const [customEnd, setCustomEnd] = useState(addDaysToDate(perthToday(), 15));
  const end = term === 'custom' ? customEnd : start && addDaysToDate(start, TERM_DAYS[term]);
  const [check, setCheck] = useState<StorageAvailability | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<StorageBooking | null>(null);
  const p = config?.storage_pricing;

  useEffect(() => {
    let active = true;
    setCheck(null);
    setCheckError(null);
    if (!start || !end) return;
    const t = setTimeout(() => {
      api.checkStorageAvailability(start, end, term).then((r) => active && setCheck(r)).catch((e) => active && setCheckError(errorText(e)));
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [start, end, term, retry]);

  if (booked)
    return (
      <Card className="mx-auto max-w-2xl">
        <div role="status" className="text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-green-700" aria-hidden />
          <h3 className="mt-3 text-xl font-bold">Storage request sent</h3>
          <p className="mt-1 text-brand-muted">Your reference is <strong className="text-brand-dark">{booked.reference_code}</strong></p>
          <p className="mt-4 font-medium">{STORAGE_LABELS[booked.storage_type]}, {leaseLabel(booked)}</p>
          <p className="mx-auto mt-3 max-w-md text-sm text-brand-muted">This is not confirmed yet. We will check it and issue an invoice. {config?.email_enabled ? 'We will email you when it is approved.' : 'Check your account for our reply.'}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <a href="#customer/bookings" className={buttonClass()}>View my bookings</a>
            <Button variant="secondary" onClick={() => { setBooked(null); setRetry(retry + 1); }}>Book more storage</Button>
          </div>
        </div>
      </Card>
    );

  const mustVerify = Boolean(user && config?.email_verification_required && !user.email_verified);
  return (
    <form
      className="grid gap-5 lg:grid-cols-[3fr_2fr]"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!user) return openAuth('login', { reason: 'Sign in to request storage. We will keep your choices.' });
        setBusy(true);
        setError(null);
        try {
          setBooked(await api.createStorageBooking({ full_name: user.full_name, business_name: user.business_name, abn: user.abn, email: user.email, phone: phone || user.phone || '', storage_type: type, start_date: start, end_date: end, duration_type: term, special_requirements: notes }));
        } catch (err) {
          setError(errorText(err));
          setRetry((r) => r + 1);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Card title="Choose your storage">
        <div className="space-y-5">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Type of space</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(STORAGE_LABELS) as StorageType[]).reverse().map((t) => (
                <label key={t} className={cn('cursor-pointer rounded-lg border p-3 text-sm focus-within:ring-2 focus-within:ring-brand-forest', type === t ? 'border-brand-forest bg-brand-mint' : 'border-line')}>
                  <span className="flex items-center gap-2 font-semibold"><input type="radio" name="storage-type" className="h-4 w-4 accent-brand-forest" checked={type === t} onChange={() => setType(t)} />{STORAGE_LABELS[t]}</span>
                  <span className="mt-1 block text-brand-muted">{NOTES[t]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="How long" value={term} onChange={(v) => setTerm(v as StorageDurationType)} options={[{ value: 'daily', label: `One day${p ? ` (${formatPrice(p.daily)})` : ''}` }, { value: 'weekly', label: `One week${p ? ` (${formatPrice(p.weekly)})` : ''}` }, { value: 'monthly', label: `30 days${p ? ` (${formatPrice(p.monthly)})` : ''}` }, { value: 'custom', label: 'Choose dates' }]} />
            <TextField label="Move in" type="date" required min={perthToday()} max={addDaysToDate(perthToday(), 365)} value={start} onChange={setStart} />
            {term === 'custom' && <TextField label="Move out" type="date" required min={start} max={start ? addDaysToDate(start, 366) : undefined} value={customEnd} onChange={setCustomEnd} hint={p ? `Over 31 days: ${formatPrice(p.long_term_daily)} a day.` : undefined} />}
          </div>
          {user && !mustVerify && (
            <>
              <TextField label="Phone" type="tel" autoComplete="tel" required minLength={8} maxLength={32} value={phone || user.phone || ''} onChange={setPhone} />
              <TextArea label="What are you storing?" optional value={notes} onChange={setNotes} maxLength={2000} hint="Include anything we should know, such as allergens or bulky items." />
              <Checkbox required checked={terms} onChange={setTerms}>I agree to the <a href="#terms" target="_blank" rel="noopener" className="font-semibold underline">Terms and Conditions</a>.</Checkbox>
            </>
          )}
          {mustVerify && <Alert tone="warning" title="Confirm your email first"><VerifyEmail /></Alert>}
        </div>
      </Card>
      <Card title="Your storage" className="self-start lg:sticky lg:top-24">
        <p className="font-semibold">{STORAGE_LABELS[type]}</p>
        {start && end && <p className="text-sm text-brand-muted">{leaseLabel({ start_date: start, end_date: end })}</p>}
        <div aria-live="polite" className="mt-4">
          {checkError ? <Alert tone="error">{checkError}</Alert> : !check ? <p className="text-sm text-brand-muted">Checking the bays…</p> : check.available ? (
            <>
              <p className="mb-2 text-sm font-medium text-green-800">{check.available_bays_count} of {check.max_bays} bays free</p>
              {check.quote && <Details items={[['Storage (inc GST)', formatMoney(check.quote.total_price)], ['Refundable bond', formatMoney(check.quote.security_deposit)], ['To pay once approved', formatMoney(check.quote.amount_payable)]]} />}
            </>
          ) : <Alert tone="warning" title="Both bays are taken">Choose different dates, or <a href="#contact" className="underline">ask us</a> about upcoming space.</Alert>}
        </div>
        {error && <Alert tone="error" className="mt-4">{error}</Alert>}
        <Button type="submit" variant="accent" size="lg" className="mt-5 w-full" busy={busy} disabled={!check?.available || mustVerify}>{user ? 'Send request' : 'Continue'}</Button>
        <p className="mt-2 text-center text-xs text-brand-muted">Nothing to pay now.</p>
      </Card>
    </form>
  );
};
