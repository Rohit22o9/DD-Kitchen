/** Words, colours and prices shared by every screen, so a status always reads the same. */
import type { Booking, Invoice, KitchenConfig, StorageBooking, StorageType } from '../types';
import { formatDisplayDate, formatDisplayTime } from '../services/api';

export type Tone = 'neutral' | 'amber' | 'blue' | 'green' | 'red';

type AnyBooking = Pick<Booking, 'status' | 'payment_status' | 'refund_due' | 'payment_notified_at'>;

export const bookingStatus = (b: AnyBooking): { label: string; tone: Tone } => {
  if (b.refund_due) return { label: b.status === 'rejected' ? 'Declined, refund due' : 'Cancelled, refund due', tone: 'red' };
  switch (b.status) {
    case 'pending':
      return { label: 'Awaiting approval', tone: 'amber' };
    case 'approved':
      return b.payment_notified_at ? { label: 'Payment to check', tone: 'blue' } : { label: 'Awaiting payment', tone: 'blue' };
    case 'confirmed':
      return { label: 'Confirmed', tone: 'green' };
    case 'completed':
      return { label: 'Completed', tone: 'neutral' };
    case 'rejected':
      return { label: 'Declined', tone: 'red' };
    case 'expired':
      return { label: 'Expired, not paid', tone: 'neutral' };
    default:
      return { label: 'Cancelled', tone: 'neutral' };
  }
};

export const invoiceStatus = (i: Pick<Invoice, 'status' | 'refunded_amount' | 'total_amount'>): { label: string; tone: Tone } => {
  if (i.status === 'paid') {
    if (!i.refunded_amount) return { label: 'Paid', tone: 'green' };
    return i.refunded_amount >= i.total_amount ? { label: 'Refunded', tone: 'neutral' } : { label: 'Part refunded', tone: 'neutral' };
  }
  if (i.status === 'overdue') return { label: 'Overdue', tone: 'red' };
  if (i.status === 'void') return { label: 'Void', tone: 'neutral' };
  return { label: 'Unpaid', tone: 'amber' };
};

export const STORAGE_LABELS: Record<StorageType, string> = { cool_room: 'Cool room', freezer: 'Freezer', dry_storage: 'Dry storage' };
export const INVOICE_KINDS: Record<string, string> = { kitchen_rental: 'Kitchen hire', storage_lease: 'Storage', custom: 'Other' };

export const isActive = (b: { status: string }) => ['pending', 'approved', 'confirmed'].includes(b.status);

type Times = Pick<Booking, 'booking_date' | 'start_time' | 'end_time' | 'end_date'>;
export const shiftTimes = (b: Times) =>
  `${formatDisplayTime(b.start_time)} to ${formatDisplayTime(b.end_time)}${b.end_date && b.end_date !== b.booking_date && (b.end_time !== '00:00' || b.start_time === '00:00') ? ' next day' : ''}`;
export const shiftLabel = (b: Times) => `${formatDisplayDate(b.booking_date)}, ${shiftTimes(b)}`;
export const leaseLabel = (s: Pick<StorageBooking, 'start_date' | 'end_date'>) => `${formatDisplayDate(s.start_date)} to ${formatDisplayDate(s.end_date)}`;

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Every half hour the kitchen can open a booking, from the configured hours. */
export const startTimes = (config: KitchenConfig | null): string[] => {
  const from = toMinutes(config?.operating_hours_start || '00:00');
  const end = config?.operating_hours_end || '24:00';
  const to = end === '00:00' ? 1440 : toMinutes(end);
  const out: string[] = [];
  for (let m = from; m < to; m += 30) out.push(toTime(m));
  return out;
};

/** "Open 24 hours", or the opening times when the kitchen keeps shorter ones. */
export const openingText = (config: KitchenConfig): string => {
  const start = config.operating_hours_start || '00:00';
  const end = config.operating_hours_end || '24:00';
  if (toMinutes(start) === 0 && ['00:00', '24:00', '23:59'].includes(end)) return 'Open 24 hours';
  return `Open ${formatDisplayTime(start)} to ${formatDisplayTime(end)}`;
};

/** Lengths on offer: the price packages, plus whole hours in between at the hourly rate. */
export const durations = (config: KitchenConfig | null): number[] => {
  const min = config?.min_rental_hours ?? 2;
  const set = new Set((config?.packages || []).map((p) => p.hours).filter((h) => h >= min));
  for (let h = Math.ceil(min); h <= 24; h++) set.add(h);
  return [...set].sort((a, b) => a - b);
};

export const hoursLabel = (h: number) => `${h} hour${h === 1 ? '' : 's'}`;

export const INTENDED_USES = [
  'Catering and events',
  'Delivery and cloud kitchen',
  'Baking and pastry',
  'Recipe testing',
  'Sauces, bottling and packaging',
  'Food truck or market prep',
  'Filming or content',
  'Cooking class or team event',
  'Commercial food production',
];
