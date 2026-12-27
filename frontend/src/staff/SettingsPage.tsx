import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, formatDisplayTime, formatMoney } from '../services/api';
import type { KitchenConfig } from '../types';
import { startTimes } from '../lib/booking';
import { Alert, Button, Card, errorText, Loading, PageHeader, SelectField, TextField, useFeedback } from '../ui';
import { useStaff } from './context';

export const SettingsPage: React.FC = () => {
  const { config } = useStaff();
  return (
    <>
      <PageHeader title="Prices and details" text="Used on the website and for every new booking. Existing bookings keep their price." />
      {config ? (
        <div className="space-y-5">
          <Packages config={config} />
          <Rates config={config} />
          <Contact config={config} />
        </div>
      ) : <Loading />}
    </>
  );
};

const useSave = () => {
  const { setConfig } = useStaff();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (body: Partial<KitchenConfig>) => {
    setBusy(true);
    setError(null);
    try {
      await api.staffUpdateConfig(body);
      setConfig(await api.getConfig());
      toast('Saved.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return { save, busy, error };
};

const Packages: React.FC<{ config: KitchenConfig }> = ({ config }) => {
  const { save, busy, error } = useSave();
  const [rows, setRows] = useState((config.packages || []).map((p) => ({ hours: String(p.hours), price: String(p.price), label: p.label || '' })));
  const set = (n: number, patch: Partial<(typeof rows)[number]>) => setRows(rows.map((r, i) => (i === n ? { ...r, ...patch } : r)));
  return (
    <Card title="Hire packages">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ packages: rows.map((r) => ({ hours: Number(r.hours), price: Number(r.price), label: r.label.trim() || `${r.hours}-hour shift` })).sort((a, b) => a.hours - b.hours) });
        }}
      >
        <p className="text-sm text-brand-muted">Prices exclude GST. Other lengths are charged at the hourly rate below.</p>
        {rows.map((r, n) => (
          <div key={n} className="grid grid-cols-2 gap-3 rounded-lg border border-line p-3 sm:grid-cols-[6rem_8rem_1fr_auto] sm:items-end">
            <TextField label="Hours" type="number" min={1} max={24} step={0.5} required value={r.hours} onChange={(hours) => set(n, { hours })} />
            <TextField label="Price ($)" type="number" min={0} step={0.01} required value={r.price} onChange={(price) => set(n, { price })} hint={undefined} />
            <TextField label="Name" optional maxLength={80} value={r.label} onChange={(l) => set(n, { label: l })} wrapClass="col-span-2 sm:col-span-1" />
            <Button variant="ghost" aria-label={`Remove the ${r.hours}-hour package`} onClick={() => setRows(rows.filter((_, i) => i !== n))} className="col-span-2 sm:col-span-1"><Trash2 className="h-4 w-4" aria-hidden /> <span className="sm:hidden">Remove</span></Button>
          </div>
        ))}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <Button variant="secondary" disabled={rows.length >= 12} onClick={() => setRows([...rows, { hours: '', price: '', label: '' }])}><Plus className="h-4 w-4" aria-hidden /> Add package</Button>
          <Button type="submit" busy={busy}>Save packages</Button>
        </div>
      </form>
    </Card>
  );
};

const Rates: React.FC<{ config: KitchenConfig }> = ({ config }) => {
  const { save, busy, error } = useSave();
  const [f, setF] = useState({
    hourly_rental_rate: String(config.hourly_rental_rate), min_rental_hours: String(config.min_rental_hours), cleaning_fee: String(config.cleaning_fee), security_deposit: String(config.security_deposit),
    operating_hours_start: config.operating_hours_start, operating_hours_end: config.operating_hours_end === '00:00' ? '24:00' : config.operating_hours_end,
  });
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const times = startTimes(null);
  const opt = (t: string) => ({ value: t, label: formatDisplayTime(t) });
  return (
    <Card title="Rates and opening hours">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save({ hourly_rental_rate: Number(f.hourly_rental_rate), min_rental_hours: Number(f.min_rental_hours), cleaning_fee: Number(f.cleaning_fee), security_deposit: Number(f.security_deposit), operating_hours_start: f.operating_hours_start, operating_hours_end: f.operating_hours_end });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField label="Hourly rate ($, ex GST)" type="number" min={0} step={0.01} required value={f.hourly_rental_rate} onChange={set('hourly_rental_rate')} hint={`${formatMoney(Number(f.hourly_rental_rate) * 1.1)} including GST`} />
          <TextField label="Shortest booking (hours)" type="number" min={1} max={24} step={0.5} required value={f.min_rental_hours} onChange={set('min_rental_hours')} />
          <TextField label="Cleaning fee ($, ex GST)" type="number" min={0} step={0.01} required value={f.cleaning_fee} onChange={set('cleaning_fee')} hint="Added to every booking. 0 for none." />
          <TextField label="Refundable bond ($)" type="number" min={0} step={0.01} required value={f.security_deposit} onChange={set('security_deposit')} />
          <SelectField label="Opens" value={f.operating_hours_start} onChange={set('operating_hours_start')} options={times.map(opt)} />
          <SelectField label="Closes" value={f.operating_hours_end} onChange={set('operating_hours_end')} options={[...times.slice(1), '24:00'].map(opt)} />
        </div>
        {error && <Alert tone="error" className="mt-4">{error}</Alert>}
        <div className="mt-4 flex justify-end"><Button type="submit" busy={busy}>Save rates and hours</Button></div>
      </form>
    </Card>
  );
};

const Contact: React.FC<{ config: KitchenConfig }> = ({ config }) => {
  const { save, busy, error } = useSave();
  const [f, setF] = useState({ kitchen_name: config.kitchen_name, kitchen_address: config.kitchen_address, kitchen_phone: config.kitchen_phone, kitchen_email: config.kitchen_email, kitchen_whatsapp: config.kitchen_whatsapp });
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <Card title="Contact details">
      <form onSubmit={(e) => { e.preventDefault(); void save(f); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Kitchen name" required maxLength={160} value={f.kitchen_name} onChange={set('kitchen_name')} />
          <TextField label="Address" required maxLength={300} value={f.kitchen_address} onChange={set('kitchen_address')} />
          <TextField label="Phone" type="tel" required maxLength={40} value={f.kitchen_phone} onChange={set('kitchen_phone')} />
          <TextField label="Email" type="email" required value={f.kitchen_email} onChange={set('kitchen_email')} />
          <TextField label="WhatsApp number" type="tel" optional maxLength={40} value={f.kitchen_whatsapp} onChange={set('kitchen_whatsapp')} hint="With the country code. Leave empty to hide it." />
        </div>
        {error && <Alert tone="error" className="mt-4">{error}</Alert>}
        <div className="mt-4 flex justify-end"><Button type="submit" busy={busy}>Save contact details</Button></div>
      </form>
    </Card>
  );
};
