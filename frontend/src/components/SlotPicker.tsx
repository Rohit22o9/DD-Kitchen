import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { api, addDaysToDate, formatDisplayDate, formatDisplayTime, formatMoney, perthToday } from '../services/api';
import type { KitchenConfig, SlotCheckResult } from '../types';
import { durations, hoursLabel, startTimes } from '../lib/booking';
import { errorText, SelectField, TextField } from '../ui';

export interface Slot {
  date: string;
  time: string;
  hours: number;
}
/** Date, start and length with a live answer from the server. `ignore` is the booking being moved. */
export const SlotPicker: React.FC<{ config: KitchenConfig | null; slot: Slot; onChange: (s: Slot) => void; onCheck: (r: SlotCheckResult | null) => void; ignore?: Slot & { reference: string } }> = ({ config, slot, onChange, onCheck, ignore }) => {
  const [check, setCheck] = useState<SlotCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const same = Boolean(ignore && ignore.date === slot.date && ignore.time === slot.time && ignore.hours === slot.hours);

  useEffect(() => {
    let active = true;
    setCheck(null);
    setError(null);
    onCheck(null);
    if (!slot.date) return;
    const t = setTimeout(() => {
      api
        .checkSlot(slot.date, slot.time, slot.hours)
        .then((r) => {
          if (!active) return;
          setCheck(r);
          onCheck(r);
        })
        .catch((err) => active && setError(errorText(err)));
    }, 250);
    return () => {
      active = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.date, slot.time, slot.hours]);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Date" type="date" required min={perthToday()} max={addDaysToDate(perthToday(), 730)} value={slot.date} onChange={(date) => onChange({ ...slot, date })} />
        <SelectField label="Start (Perth)" value={slot.time} onChange={(time) => onChange({ ...slot, time })} options={startTimes(config).map((t) => ({ value: t, label: formatDisplayTime(t) }))} />
        <SelectField label="Length" value={String(slot.hours)} onChange={(h) => onChange({ ...slot, hours: Number(h) })} options={durations(config).map((h) => ({ value: String(h), label: hoursLabel(h) }))} />
      </div>
      <div aria-live="polite" className="min-h-6 text-sm">
        {error ? (
          <p className="flex items-center gap-2 font-medium text-red-700"><AlertCircle className="h-4 w-4 shrink-0" aria-hidden /> {error}</p>
        ) : same ? (
          <p className="text-brand-muted">This is the current time.</p>
        ) : !check ? (
          <p className="flex items-center gap-2 text-brand-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking the calendar…</p>
        ) : check.available ? (
          <p className="flex items-center gap-2 font-medium text-green-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> Free, ends {formatDisplayTime(check.end_time)}
            {check.end_date && check.end_date !== slot.date ? ` on ${formatDisplayDate(check.end_date)}` : ''}. {formatMoney(check.quote.total_price)} inc GST
            {check.quote.security_deposit ? ` + ${formatMoney(check.quote.security_deposit)} bond` : ''}
          </p>
        ) : (
          <p className="flex items-start gap-2 font-medium text-red-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {ignore ? `${check.reason || 'Not available.'} If the only clash is this booking's own time, you can still save.` : check.reason || 'Not available.'}</p>
        )}
      </div>
    </div>
  );
};
