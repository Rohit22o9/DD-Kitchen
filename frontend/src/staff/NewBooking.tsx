import React, { useId, useState } from 'react';
import { addDaysToDate, api, perthToday } from '../services/api';
import type { Booking, SlotCheckResult, User } from '../types';
import { INTENDED_USES } from '../lib/booking';
import { useDebounced, useLoad } from '../lib/useLoad';
import { Alert, Button, Checkbox, Dialog, errorText, SearchBox, SelectField, Tabs, TextArea, TextField, useFeedback } from '../ui';
import { useStaff } from './context';
import { SlotPicker, type Slot } from './shared';

/** Take a booking over the phone or at the counter. */
export const NewBooking: React.FC<{ date?: string; onClose: () => void; onCreated: (b: Booking) => void }> = ({ date, onClose, onCreated }) => {
  const { can, config, changed } = useStaff();
  const { toast } = useFeedback();
  const [who, setWho] = useState<'existing' | 'new'>(can('customers') ? 'existing' : 'new');
  const [picked, setPicked] = useState<User | null>(null);
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const found = useLoad(async () => (can('customers') && term.length >= 2 ? (await api.staffCustomers({ search: term, limit: 6 })).items : []), [term]);
  const [person, setPerson] = useState({ full_name: '', email: '', phone: '', business_name: '', abn: '' });
  const [slot, setSlot] = useState<Slot>({ date: date || addDaysToDate(perthToday(), 1), time: '09:00', hours: config?.packages?.find((p) => p.hours === 4)?.hours ?? config?.min_rental_hours ?? 4 });
  const [check, setCheck] = useState<SlotCheckResult | null>(null);
  const [use, setUse] = useState(INTENDED_USES[0]);
  const [team, setTeam] = useState('2');
  const [notes, setNotes] = useState('');
  const [approve, setApprove] = useState(true);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const set = (k: keyof typeof person) => (v: string) => setPerson({ ...person, [k]: v });
  const dirty = Boolean(picked || person.full_name || person.email || person.phone || notes);

  return (
    <Dialog
      title="New booking"
      size="lg"
      onClose={onClose}
      dirty={dirty && !busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Go back</Button>
          <Button type="submit" form={id} busy={busy} disabled={!check?.available || !terms || (who === 'existing' && !picked)}>
            {approve ? 'Book and issue invoice' : 'Save as request'}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className="space-y-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const b = await api.staffCreateBooking({
              ...(who === 'existing' && picked
                ? { user_id: String(picked.id), phone: picked.phone ? undefined : person.phone }
                : { customer: { full_name: person.full_name, email: person.email, phone: person.phone, business_name: person.business_name || undefined, abn: person.abn || undefined } }),
              booking_date: slot.date,
              start_time: slot.time,
              duration_hours: slot.hours,
              intended_use: use,
              team_size: Number(team),
              admin_notes: notes || undefined,
              approve,
              terms_confirmed: true,
            });
            toast(`Booked: ${b.reference_code}`);
            changed();
            onCreated(b);
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">When</legend>
          <SlotPicker config={config} slot={slot} onChange={setSlot} onCheck={setCheck} />
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">Customer</legend>
          {can('customers') && <Tabs label="Customer type" value={who} onChange={setWho} items={[{ value: 'existing', label: 'Has an account' }, { value: 'new', label: 'No account yet' }]} />}
          {who === 'existing' ? (
            picked ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
                  <div className="min-w-0"><p className="font-semibold">{picked.full_name}</p><p className="truncate text-brand-muted">{[picked.business_name, picked.email, picked.phone].filter(Boolean).join(' · ')}</p></div>
                  <Button size="sm" variant="secondary" onClick={() => setPicked(null)}>Change</Button>
                </div>
                {!picked.phone && <TextField label="Phone (none on file)" type="tel" required value={person.phone} onChange={set('phone')} />}
              </div>
            ) : (
              <div>
                <SearchBox wide label="Find a customer" placeholder="Name, business, email or phone" value={search} onChange={setSearch} />
                {term.length >= 2 && (
                  <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
                    {found.error && <li className="p-3 text-red-700">{found.error}</li>}
                    {found.data?.map((u) => (
                      <li key={u.id}>
                        <button type="button" disabled={u.disabled} onClick={() => setPicked(u)} className="block w-full px-3 py-2.5 text-left hover:bg-brand-mint disabled:opacity-50">
                          <span className="font-semibold">{u.full_name}</span> <span className="text-brand-muted">{[u.business_name, u.email].filter(Boolean).join(' · ')}{u.disabled ? ' · account disabled' : ''}</span>
                        </button>
                      </li>
                    ))}
                    {found.data?.length === 0 && !found.loading && <li className="p-3 text-brand-muted">No customer found. Choose “No account yet” to enter their details.</li>}
                  </ul>
                )}
              </div>
            )
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Full name" required value={person.full_name} onChange={set('full_name')} maxLength={120} />
              <TextField label="Business" optional value={person.business_name} onChange={set('business_name')} maxLength={160} />
              <TextField label="Email" type="email" required value={person.email} onChange={set('email')} hint="If they later sign up with this email, the booking appears in their account." />
              <TextField label="Phone" type="tel" required value={person.phone} onChange={set('phone')} />
              <TextField label="ABN" optional value={person.abn} onChange={set('abn')} inputMode="numeric" />
            </div>
          )}
        </fieldset>

        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-semibold">Details</legend>
          <SelectField label="Use" value={use} onChange={setUse} options={INTENDED_USES.map((u) => ({ value: u, label: u }))} />
          <TextField label="People" type="number" min={1} max={50} required value={team} onChange={setTeam} />
          <TextArea label="Staff notes" optional value={notes} onChange={setNotes} maxLength={2000} rows={2} wrapClass="sm:col-span-2" />
        </fieldset>

        <div className="space-y-3">
          <Checkbox checked={approve} onChange={setApprove}>Approve now and issue the invoice</Checkbox>
          <Checkbox checked={terms} onChange={setTerms} required>The customer has agreed to the Terms and Conditions</Checkbox>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};
