import React from 'react';
import { ChevronRight, Lock, Plus } from 'lucide-react';
import { api, formatDisplayDate, formatDisplayTime, formatMoney } from '../services/api';
import type { Booking, DaySchedule, StorageBooking } from '../types';
import { bookingStatus, leaseLabel, shiftLabel, shiftTimes, STORAGE_LABELS } from '../lib/booking';
import { go } from '../lib/route';
import { useLoad } from '../lib/useLoad';
import { Badge, Button, Card, Empty, Loaded, PageHeader } from '../ui';
import { useStaff } from './context';

interface Item {
  key: string;
  href: string;
  title: string;
  text: string;
  amount?: number;
  bond?: number;
  flag?: string;
}
const kitchen = (b: Booking): Item => ({ key: b.reference_code, href: `#admin/bookings?ref=${b.reference_code}`, title: b.business_name || b.full_name, text: shiftLabel(b), amount: b.amount_payable, bond: b.security_deposit, flag: b.payment_notified_at && b.payment_status === 'unpaid' ? 'Says paid' : undefined });
const bay = (s: StorageBooking): Item => ({ key: s.reference_code, href: `#admin/storage?ref=${s.reference_code}`, title: s.business_name || s.full_name, text: `${STORAGE_LABELS[s.storage_type]} storage, ${leaseLabel(s)}`, amount: s.amount_payable, bond: s.security_deposit, flag: s.payment_notified_at && s.payment_status === 'unpaid' ? 'Says paid' : undefined });

const Queue: React.FC<{ title: string; items: Item[] }> = ({ title, items }) =>
  items.length === 0 ? null : (
    <Card flush title={<>{title} <span className="ml-1 text-sm font-medium text-brand-muted">{items.length}</span></>}>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i.key}>
            <a href={i.href} className="flex items-center gap-3 px-4 py-3 hover:bg-brand-cream sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">{i.title} {i.flag && <Badge tone="blue">{i.flag}</Badge>}</span>
                <span className="block text-sm text-brand-muted">{i.text}</span>
              </span>
              {i.amount !== undefined && <span className="text-right text-sm font-medium tabular-nums">{formatMoney(i.amount)}{Boolean(i.bond) && <span className="block text-xs font-normal text-brand-muted">with {formatMoney(i.bond)} bond</span>}</span>}
              <ChevronRight className="h-4 w-4 shrink-0 text-brand-muted" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );

const Day: React.FC<{ title: string; day: DaySchedule }> = ({ title, day }) => {
  const rows = [
    ...day.bookings.map((b) => ({ at: `${b.booking_date} ${b.start_time}`, b })),
    ...day.blocks.map((x) => ({ at: `${x.block_date} ${x.start_time}`, x })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <Card flush title={title} action={<span className="text-sm text-brand-muted">{formatDisplayDate(day.date)}</span>}>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-brand-muted sm:px-5">Nothing booked.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => {
            if ('b' in r && r.b) {
              const s = bookingStatus(r.b);
              return (
                <li key={r.b.reference_code}>
                  <a href={`#admin/bookings?ref=${r.b.reference_code}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-brand-cream sm:px-5">
                    <span className="min-w-0"><span className="block text-sm font-semibold">{r.b.booking_date !== day.date && 'From the day before, '}{shiftTimes(r.b)}</span><span className="block text-sm text-brand-muted">{r.b.business_name || r.b.full_name} · {r.b.team_size} {r.b.team_size === 1 ? 'person' : 'people'}</span></span>
                    <Badge tone={s.tone}>{s.label}</Badge>
                  </a>
                </li>
              );
            }
            const x = (r as { x: DaySchedule['blocks'][number] }).x;
            return (
              <li key={x.id} className="flex items-center gap-2 px-4 py-3 text-sm text-brand-muted sm:px-5"><Lock className="h-4 w-4" aria-hidden /> Closed {formatDisplayTime(x.start_time)} to {formatDisplayTime(x.end_time)}{x.reason && `: ${x.reason}`}</li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

export const Overview: React.FC = () => {
  const { user, can, isSuper, version } = useStaff();
  const state = useLoad(() => api.staffDashboard(), [version]);
  return (
    <>
      <PageHeader title={`Hello, ${user.full_name.split(' ')[0]}`} text="What needs someone, and who is in the kitchen." actions={can('bookings') && <Button onClick={() => go('admin/bookings?new=')}><Plus className="h-4 w-4" aria-hidden /> New booking</Button>} />
      <Loaded state={state} rows={6}>
        {({ queue: q, today, tomorrow }) => {
          const due = (b: Booking | StorageBooking) => (isSuper ? `#admin/finance?ref=${b.reference_code}` : undefined);
          const lists: [string, Item[]][] = [
            ['Requests to approve', [...q.pending_bookings.map(kitchen), ...q.storage_pending.map(bay)]],
            ['Waiting for payment', [...q.awaiting_payment.map(kitchen), ...q.storage_awaiting_payment.map(bay)].sort((a, b) => Number(Boolean(b.flag)) - Number(Boolean(a.flag)))],
            ['Refunds due', [...q.refunds_due.map((b) => ({ ...kitchen(b), href: due(b) || kitchen(b).href })), ...q.storage_refunds_due.map((s) => ({ ...bay(s), href: due(s) || bay(s).href }))]],
            ['Bonds to settle', q.bonds_to_settle.map((b) => ({ key: b.invoice_number, href: `#admin/finance?view=bonds&ref=${b.booking_reference}`, title: b.customer_name, text: `${b.booking_reference}, shift finished`, amount: b.amount }))],
            ['New enquiries', q.new_enquiries.map((e) => ({ key: String(e.id), href: `#admin/enquiries?id=${e.id}`, title: e.business_name || e.full_name || e.email, text: e.message.length > 90 ? `${e.message.slice(0, 90)}…` : e.message }))],
          ];
          const waiting = lists.some(([, l]) => l.length);
          return (
            <div className={can('bookings') ? 'grid gap-5 lg:grid-cols-[3fr_2fr]' : ''}>
              <div className="space-y-5">
                {waiting ? lists.map(([t, l]) => <Queue key={t} title={t} items={l} />) : <Card><Empty title="All caught up">New requests, payments and enquiries appear here.</Empty></Card>}
              </div>
              {can('bookings') && <div className="space-y-5"><Day title="Today" day={today} /><Day title="Tomorrow" day={tomorrow} /></div>}
            </div>
          );
        }}
      </Loaded>
    </>
  );
};
