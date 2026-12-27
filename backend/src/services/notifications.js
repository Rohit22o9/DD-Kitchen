/**
 * Every customer and staff email about a booking or storage lease is built
 * here, so all code paths (approval, bank import, refunds, expiry ...) send
 * the same information.
 */
const env = require('../config/env');
const { toDollars } = require('../utils/money');
const { bookingRow, storageRow, email } = require('./syncPayloads');
const outbox = require('./outboxService');

const invoiceData = (inv) =>
  inv ? { invoice_number: inv.invoice_number, due_date: inv.due_date, amount_payable: toDollars(inv.amount_payable_cents) } : {};

const bookingData = (b, extra = {}) => ({
  reference_code: b.reference_code,
  full_name: b.full_name,
  booking_date: b.booking_date,
  start_time: b.start_time,
  end_date: b.end_date,
  end_time: b.end_time,
  total: toDollars(b.total_cents),
  bond: toDollars(b.security_deposit_cents),
  paid: b.payment_status === 'paid',
  ...extra,
});

const storageData = (s, extra = {}) => ({
  reference_code: s.reference_code,
  full_name: s.full_name,
  bay_number: s.bay_number,
  start_date: s.start_date,
  end_date: s.end_date,
  total: toDollars(s.total_cents),
  bond: toDollars(s.security_deposit_cents),
  paid: s.payment_status === 'paid',
  ...extra,
});

/** Sync the sheet row and, when a template is given, email the customer. */
const booking = (b, template, { session, extra } = {}) =>
  outbox.enqueue('upsert_booking', { row: bookingRow(b), email: template ? email(b.email, template, bookingData(b, extra)) : undefined }, session);

const storage = (s, template, { session, extra } = {}) =>
  outbox.enqueue('upsert_storage', { row: storageRow(s), email: template ? email(s.email, template, storageData(s, extra)) : undefined }, session);

/** Tell the staff inbox that something needs attention (only when ADMIN_NOTIFY_EMAIL is set). */
const staff = (template, data, session) =>
  env.ADMIN_NOTIFY_EMAIL ? outbox.enqueue('send_email', email(env.ADMIN_NOTIFY_EMAIL, template, { ...data, full_name: 'team' }), session) : null;

module.exports = { booking, storage, staff, bookingData, storageData, invoiceData };
