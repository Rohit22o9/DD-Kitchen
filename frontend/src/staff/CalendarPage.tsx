import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Plus } from 'lucide-react';
import { addDaysToDate, api, formatDisplayTime, perthToday } from '../services/api';
import type { CalendarData } from '../types';
import { bookingStatus, type Tone } from '../lib/booking';
import { go } from '../lib/route';
import { useLoad } from '../lib/useLoad';
import { Button, Card, cn, Loaded, PageHeader, Tabs } from '../ui';
import { useStaff } from './context';

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
const weekday = (d: string) => (utc(d).getUTCDay() + 6) % 7; // Monday = 0
const text = (d: string, o: Intl.DateTimeFormatOptions) => utc(d).toLocaleDateString('en-AU', { timeZone: 'UTC', ...o });
const COLOURS: Record<Tone, string> = {
  amber: 'border-amber-500 bg-amber-50',
  blue: 'border-sky-600 bg-sky-50',
  green: 'border-green-700 bg-green-50',
  red: 'border-red-600 bg-red-50',
  neutral: 'border-gray-400 bg-gray-50',
};

export const CalendarPage: React.FC = () => {
  const { version } = useStaff();
  const today = perthToday();
  const [view, setView] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState(today);

  // The week view starts today, not on a Monday that may be six days gone.
  const first = view === 'week' ? anchor : `${anchor.slice(0, 7)}-01`;
  const from = view === 'week' ? first : addDaysToDate(first, -weekday(first));
  const last = view === 'week' ? addDaysToDate(first, 6) : new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const to = view === 'week' ? last : addDaysToDate(last, 6 - weekday(last));
  const days: string[] = [];
  for (let d = from; d <= to; d = addDaysToDate(d, 1)) days.push(d);
  const state = useLoad(() => api.staffCalendar(from, to), [from, to, version]);

  const move = (n: number) => setAnchor(view === 'week' ? addDaysToDate(anchor, 7 * n) : new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 10));
  const title = view === 'week' ? `${text(first, { day: 'numeric', month: 'short' })} to ${text(last, { day: 'numeric', month: 'short', year: 'numeric' })}` : text(first, { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHeader title="Calendar" text="All times are Perth time." actions={<Button onClick={() => go('admin/bookings?new=')}><Plus className="h-4 w-4" aria-hidden /> New booking</Button>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => move(-1)} aria-label={`Previous ${view}`}><ChevronLeft className="h-4 w-4" aria-hidden /></Button>
          <Button variant="secondary" size="sm" onClick={() => setAnchor(today)}>Today</Button>
          <Button variant="secondary" size="sm" onClick={() => move(1)} aria-label={`Next ${view}`}><ChevronRight className="h-4 w-4" aria-hidden /></Button>
          <h2 className="ml-1 font-semibold" aria-live="polite">{title}</h2>
        </div>
        <Tabs label="Calendar view" value={view} onChange={setView} items={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
      </div>
      <Card flush>
        <Loaded state={state} rows={7}>
          {(data) => (
            <div className="md:grid md:grid-cols-7">
              {days.map((d) => <DayCell key={d} date={d} data={data} today={today} tall={view === 'week'} faded={view === 'month' && d.slice(0, 7) !== first.slice(0, 7)} />)}
            </div>
          )}
        </Loaded>
      </Card>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-muted">
        {([['amber', 'Awaiting approval'], ['blue', 'Awaiting payment'], ['green', 'Confirmed'], ['neutral', 'Completed']] as const).map(([t, l]) => (
          <li key={t} className="flex items-center gap-1.5"><span className={cn('h-3 w-3 rounded-sm border-l-4', COLOURS[t])} aria-hidden /> {l}</li>
        ))}
        <li className="flex items-center gap-1.5"><Lock className="h-3 w-3" aria-hidden /> Closed</li>
      </ul>
    </>
  );
};

const DayCell: React.FC<{ date: string; data: CalendarData; today: string; tall: boolean; faded: boolean }> = ({ date, data, today, tall, faded }) => {
  const inDay = (start: string, end: string, endTime: string) => start <= date && (end > date || (end === date && (endTime !== '00:00' || start === end)));
  const bookings = data.bookings.filter((b) => inDay(b.booking_date, b.end_date || b.booking_date, b.end_time));
  const blocks = data.blocks.filter((b) => b.block_date === date);
  const empty = !bookings.length && !blocks.length;
  return (
    <section
      aria-label={text(date, { weekday: 'long', day: 'numeric', month: 'long' })}
      className={cn('border-b border-line p-3 md:border-r md:p-2 md:[&:nth-child(7n)]:border-r-0', tall ? 'md:min-h-72' : 'md:min-h-28', faded && 'max-md:hidden md:bg-gray-50', empty && !tall && 'max-md:hidden')}
    >
      <h3 className={cn('mb-2 text-xs font-semibold', faded ? 'text-gray-500' : 'text-brand-muted')}>
        <span className="mr-1">{text(date, { weekday: 'short' })}</span>
        <span className={cn(date === today && 'rounded bg-brand-forest px-1.5 py-0.5 text-white')}>{text(date, { day: 'numeric' })}</span>
        <span className="ml-1 md:hidden">{text(date, { month: 'short' })}</span>
      </h3>
      <ul className="space-y-1.5">
        {bookings.map((b) => {
          const s = bookingStatus(b);
          return (
            <li key={b.reference_code}>
              <button type="button" onClick={() => go(`admin/bookings?ref=${b.reference_code}`)} className={cn('block w-full rounded border-l-4 px-2 py-1.5 text-left text-xs hover:brightness-95', COLOURS[s.tone])}>
                <span className="block font-semibold">{b.booking_date === date ? formatDisplayTime(b.start_time) : 'Until'}{b.booking_date === date ? '–' : ' '}{formatDisplayTime(b.end_time)}</span>
                <span className="block break-words">{b.business_name || b.full_name}</span>
                <span className="sr-only">{s.label}</span>
              </button>
            </li>
          );
        })}
        {blocks.map((x) => (
          <li key={x.id} className="flex gap-1 rounded bg-gray-100 px-2 py-1.5 text-xs text-gray-700"><Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /><span>{formatDisplayTime(x.start_time)}–{x.end_time === '24:00' ? 'midnight' : formatDisplayTime(x.end_time)} {x.reason}</span></li>
        ))}
        {empty && tall && <li className="text-xs text-brand-muted md:sr-only">Nothing booked</li>}
      </ul>
      {tall && date >= today && (
        <button type="button" onClick={() => go(`admin/bookings?new=&date=${date}`)} aria-label={`Book ${text(date, { weekday: 'long', day: 'numeric', month: 'long' })}`} className="mt-2 flex min-h-8 w-full items-center justify-center gap-1 rounded border border-dashed border-line text-xs text-brand-muted hover:border-brand-forest hover:text-brand-forest">
          <Plus className="h-3 w-3" aria-hidden /> Book
        </button>
      )}
    </section>
  );
};
