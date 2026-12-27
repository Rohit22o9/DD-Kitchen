import { describe, expect, test } from 'vitest';
import type { KitchenConfig } from '../types';
import { bookingStatus, durations, invoiceStatus, openingText, shiftTimes, startTimes } from '../lib/booking';
import { parseHash } from '../lib/route';
import { addDaysToDate, formatDateTime, formatDisplayDate, formatMoney, formatPrice, normalizeDate } from '../services/api';

const config = (o: Partial<KitchenConfig>) => ({ operating_hours_start: '00:00', operating_hours_end: '24:00', min_rental_hours: 2, packages: [], ...o }) as KitchenConfig;

describe('times on offer', () => {
  test('every half hour of the day when open 24 hours', () => {
    const all = startTimes(config({}));
    expect(all).toHaveLength(48);
    expect([all[0], all.at(-1)]).toEqual(['00:00', '23:30']);
    expect(openingText(config({}))).toBe('Open 24 hours');
  });
  test('only within shorter opening hours', () => {
    const c = config({ operating_hours_start: '06:00', operating_hours_end: '08:00' });
    expect(startTimes(c)).toEqual(['06:00', '06:30', '07:00', '07:30']);
    expect(openingText(c)).toBe('Open 6:00 AM to 8:00 AM');
  });
  test('lengths include packages, start at the minimum and stop at 24', () => {
    const c = config({ min_rental_hours: 3, packages: [{ hours: 2 }, { hours: 4.5 }] as KitchenConfig['packages'] });
    const d = durations(c);
    expect(d.slice(0, 4)).toEqual([3, 4, 4.5, 5]);
    expect(d).not.toContain(2);
    expect(d.at(-1)).toBe(24);
  });
});

describe('statuses', () => {
  const b = { status: 'pending', payment_status: 'unpaid', refund_due: false } as Parameters<typeof bookingStatus>[0];
  test.each([
    [{}, 'Awaiting approval'],
    [{ status: 'approved' }, 'Awaiting payment'],
    [{ status: 'approved', payment_notified_at: '2026-01-01T00:00:00Z' }, 'Payment to check'],
    [{ status: 'confirmed', payment_status: 'paid' }, 'Confirmed'],
    [{ status: 'cancelled', refund_due: true }, 'Cancelled, refund due'],
    [{ status: 'expired' }, 'Expired, not paid'],
  ])('%o reads "%s"', (change, label) => {
    expect(bookingStatus({ ...b, ...change } as typeof b).label).toBe(label);
  });
  test('part and full refunds are told apart', () => {
    expect(invoiceStatus({ status: 'paid', total_amount: 100, refunded_amount: 40 }).label).toBe('Part refunded');
    expect(invoiceStatus({ status: 'paid', total_amount: 100, refunded_amount: 100 }).label).toBe('Refunded');
  });
});

describe('dates, times and money', () => {
  const at = (start_time: string, end_time: string, end_date = '2027-01-02') => ({ booking_date: '2027-01-01', start_time, end_time, end_date });
  test('shifts that pass midnight say so', () => {
    expect(shiftTimes(at('22:00', '02:00'))).toBe('10:00 PM to 2:00 AM next day');
    expect(shiftTimes(at('20:00', '00:00'))).toBe('8:00 PM to 12:00 AM');
    expect(shiftTimes(at('00:00', '00:00'))).toBe('12:00 AM to 12:00 AM next day');
    expect(shiftTimes(at('09:00', '13:00', '2027-01-01'))).toBe('9:00 AM to 1:00 PM');
  });
  test('Perth time, whatever the computer is set to', () => {
    expect(normalizeDate('2026-12-31T16:30:00Z')).toBe('2027-01-01');
    expect(formatDateTime('2026-12-31T16:30:00Z')).toMatch(/1 Jan 2027.*12:30/);
    expect(formatDisplayDate('2027-01-01')).toMatch(/^Fri/);
    expect(addDaysToDate('2028-02-28', 1)).toBe('2028-02-29');
  });
  test('money', () => {
    expect(formatMoney(1234.5)).toBe('$1,234.50');
    expect(formatPrice(750)).toBe('$750');
    expect(formatPrice(12.5)).toBe('$12.50');
  });
});

test('addresses are read the same with or without a leading slash', () => {
  expect(parseHash('#admin/bookings?ref=DD-1').segments).toEqual(['admin', 'bookings']);
  expect(parseHash('#/admin/bookings?ref=DD-1').params.get('ref')).toBe('DD-1');
  expect(parseHash('').segments).toEqual([]);
});
