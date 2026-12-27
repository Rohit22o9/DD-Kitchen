import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api, addDaysToDate, formatDisplayDate, formatDisplayTime, perthToday } from '../services/api';
import type { DayAvailabilitySummary } from '../types';
import { useLoad } from '../lib/useLoad';
import { Button, cn } from '../ui';

const LOOK: Record<DayAvailabilitySummary['status'], { label: string; dot: string }> = {
  available: { label: 'Free all day', dot: 'bg-green-600' },
  partially_booked: { label: 'Some times taken', dot: 'bg-amber-500' },
  fully_booked: { label: 'Full', dot: 'bg-red-600' },
  blocked: { label: 'Closed', dot: 'bg-gray-500' },
};
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_AHEAD = 365;

/** Month view of the real calendar. Choosing a day shows which times are taken. */
export const AvailabilityCalendar: React.FC<{ value: string; onChange: (d: string) => void }> = ({ value, onChange }) => {
  const today = perthToday();
  const [month, setMonth] = useState((value || today).slice(0, 7));
  const [y, m] = month.split('-').map(Number);
  const state = useLoad(() => api.getMonthAvailability(y, m), [month]);
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  const last = addDaysToDate(today, MAX_AHEAD);
  const days = state.loading ? null : state.data;
  const chosen = value.slice(0, 7) === month ? days?.[value] : undefined;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <Button variant="ghost" aria-label="Previous month" disabled={month <= today.slice(0, 7)} onClick={() => shift(-1)}><ChevronLeft className="h-5 w-5" aria-hidden /></Button>
        <p className="font-semibold" aria-live="polite">{new Date(`${first}T00:00:00Z`).toLocaleDateString('en-AU', { timeZone: 'UTC', month: 'long', year: 'numeric' })}</p>
        <Button variant="ghost" aria-label="Next month" disabled={month >= last.slice(0, 7)} onClick={() => shift(1)}><ChevronRight className="h-5 w-5" aria-hidden /></Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-brand-muted" aria-hidden>{DAYS.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="Choose a date">
        {Array.from({ length: lead }, (_, i) => <span key={i} />)}
        {Array.from({ length: count }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`;
          const info = days?.[date];
          const off = date < today || date > last || info?.status === 'blocked' || info?.status === 'fully_booked';
          const look = info && LOOK[info.status];
          return (
            <button
              key={date}
              type="button"
              disabled={off}
              aria-pressed={value === date}
              aria-label={`${formatDisplayDate(date)}${date < today ? '' : look ? `, ${look.label}` : ''}`}
              onClick={() => onChange(date)}
              className={cn('flex min-h-11 flex-col items-center justify-center rounded-lg text-sm font-medium', value === date ? 'bg-brand-forest text-white' : off ? 'text-gray-500' : 'hover:bg-brand-mint', date === today && value !== date && 'ring-1 ring-inset ring-brand-forest')}
            >
              {i + 1}
              <span aria-hidden className={cn('mt-0.5 h-1.5 w-1.5 rounded-full', date >= today && look ? look.dot : 'bg-transparent', value === date && 'ring-1 ring-white')} />
            </button>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-muted">
        {Object.values(LOOK).map((l) => <li key={l.label} className="flex items-center gap-1.5"><span aria-hidden className={cn('h-2 w-2 rounded-full', l.dot)} />{l.label}</li>)}
      </ul>
      {state.error && <p role="alert" className="mt-3 text-sm text-red-700">{state.error} <button type="button" className="underline" onClick={state.reload}>Try again</button></p>}
      {chosen && chosen.slots.length > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm">
          <span className="font-medium">Taken on {formatDisplayDate(value)}:</span> {chosen.slots.map((s) => `${formatDisplayTime(s.start_time)} to ${formatDisplayTime(s.end_time)}`).join(', ')}
        </p>
      )}
    </div>
  );
};
