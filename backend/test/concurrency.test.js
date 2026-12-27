/** Many people pressing "Book" at the same moment. */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, reset, makeUser, api, day, bookingBody } = require('./helpers');
const Booking = require('../src/models/Booking');
const BookingSlot = require('../src/models/BookingSlot');
const StorageBooking = require('../src/models/StorageBooking');
const Invoice = require('../src/models/Invoice');

before(setup);
after(teardown);
beforeEach(reset);

/** No two live bookings may overlap, whatever happened. */
const assertNoOverlap = async () => {
  const live = await Booking.find({ status: { $in: ['pending', 'approved', 'confirmed'] } }).sort({ start_at: 1 }).lean();
  for (let i = 1; i < live.length; i++) assert.ok(live[i].start_at >= live[i - 1].end_at, 'two bookings overlap');
  const slots = live.reduce((n, b) => n + b.duration_hours * 2, 0);
  assert.equal(await BookingSlot.countDocuments({ kind: 'booking' }), slots);
  return live;
};
const tally = (list) => list.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});

test('30 customers want the same time: exactly one gets it', async () => {
  const users = await Promise.all(Array.from({ length: 30 }, () => makeUser()));
  const res = await Promise.all(users.map((u) => api().post('/api/bookings').set(u.auth).send(bookingBody())));
  assert.deepEqual(tally(res), { 201: 1, 409: 29 });
  assert.equal((await assertNoOverlap()).length, 1);
});

test('40 partly overlapping requests of different lengths never overlap once stored', async () => {
  const users = await Promise.all(Array.from({ length: 40 }, () => makeUser()));
  const res = await Promise.all(
    users.map((u, i) => {
      const half = (i * 7) % 40; // spread starts through the day in half hours
      return api().post('/api/bookings').set(u.auth).send(bookingBody({ start_time: `${String(Math.floor(half / 2)).padStart(2, '0')}:${half % 2 ? '30' : '00'}`, duration_hours: 2 + (i % 5) }));
    })
  );
  assert.ok(res.every((r) => [201, 409].includes(r.status)), JSON.stringify(tally(res)));
  assert.equal((await assertNoOverlap()).length, tally(res)[201]);
});

test('bookings, staff moves and maintenance blocks racing for one window: one winner', async () => {
  const staff = await makeUser('staff_admin');
  const customers = await Promise.all(Array.from({ length: 5 }, () => makeUser()));
  const other = (await api().post('/api/bookings').set(customers[0].auth).send(bookingBody({ booking_date: day(6) }))).body.reference_code;
  const res = await Promise.all([
    ...customers.map((c) => api().post('/api/bookings').set(c.auth).send(bookingBody())),
    api().patch(`/api/admin/bookings/${other}`).set(staff.auth).send({ booking_date: day(3) }),
    api().post('/api/admin/blocked-slots').set(staff.auth).send({ block_date: day(3), start_time: '08:00', end_time: '12:00' }),
  ]);
  assert.equal(res.filter((r) => r.status < 300).length, 1, JSON.stringify(tally(res)));
  await assertNoOverlap();
});

test('ten requests for two storage bays: exactly two succeed, in different bays', async () => {
  const users = await Promise.all(Array.from({ length: 10 }, () => makeUser()));
  const body = { phone: '0400 000 000', storage_type: 'dry_storage', start_date: day(2), end_date: day(9), duration_type: 'weekly', terms_accepted: true };
  const res = await Promise.all(users.map((u) => api().post('/api/storage-bookings').set(u.auth).send(body)));
  assert.deepEqual(tally(res), { 201: 2, 409: 8 });
  assert.deepEqual((await StorageBooking.find().distinct('bay_number')).sort(), [1, 2]);
});

test('approving and paying the same booking many times at once issues one invoice and one payment', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  await Promise.all(Array.from({ length: 8 }, () => api().patch(`/api/admin/bookings/${ref}/status`).set(staff.auth).send({ payment_status: 'paid' })));
  const invoices = await Invoice.find();
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].payments.length, 1);
});
