/** Staff and super admin workflows, end to end through the API. */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, reset, makeUser, api, day, bookingBody } = require('./helpers');
const Booking = require('../src/models/Booking');
const BookingSlot = require('../src/models/BookingSlot');
const Invoice = require('../src/models/Invoice');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const { autoComplete } = require('../src/services/bookingService');

before(setup);
after(teardown);
beforeEach(reset);

const walkIn = (over = {}) => ({
  customer: { full_name: 'Walk In', email: 'walkin@example.test', phone: '0400 000 000' },
  booking_date: day(3), start_time: '09:00', duration_hours: 4, terms_confirmed: true, ...over,
});
const actions = async () => (await AuditLog.find().sort({ at: 1 }).lean()).map((a) => a.action);

test('staff can book for a customer with or without an account, and approve in one step', async () => {
  const staff = await makeUser('staff_admin');
  const customer = await makeUser('hirer', { full_name: 'Has Account' });
  const post = (body) => api().post('/api/admin/bookings').set(staff.auth).send(body);

  const a = await post({ ...walkIn({ customer: undefined }), user_id: String(customer.user._id), approve: true });
  assert.equal(a.status, 201);
  assert.equal(a.body.status, 'approved');
  assert.equal(a.body.email, customer.user.email);
  assert.equal(await Invoice.countDocuments({ status: 'pending' }), 1);
  assert.equal((await api().get('/api/auth/bookings').set(customer.auth)).body.length, 1);

  assert.equal((await post(walkIn())).status, 409); // same slot
  const b = await post(walkIn({ start_time: '14:00' }));
  assert.equal(b.status, 201);
  assert.equal(b.body.status, 'pending');
  assert.equal(b.body.user_id, undefined);
  assert.equal((await post(walkIn({ terms_confirmed: false, start_time: '20:00' }))).status, 400);
  assert.equal((await post(walkIn({ customer: undefined, start_time: '20:00' }))).status, 400);
  assert.deepEqual(await actions(), ['booking.created', 'booking.created']);
});

test('moving a booking frees the old time, claims the new one and replaces an unpaid invoice', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  await api().patch(`/api/admin/bookings/${ref}/status`).set(staff.auth).send({ status: 'approved' });
  // Overlaps its own old time: must still work.
  const res = await api().patch(`/api/admin/bookings/${ref}`).set(staff.auth).send({ start_time: '11:00', duration_hours: 8 });
  assert.equal(res.status, 200, res.body.error);
  assert.equal(res.body.end_time, '19:00');
  assert.equal(res.body.base_price, 256);
  assert.equal(await BookingSlot.countDocuments(), 16);
  assert.deepEqual((await Invoice.find().sort({ createdAt: 1 }).lean()).map((i) => i.status), ['void', 'pending']);
  const live = await Invoice.findOne({ status: 'pending' });
  assert.match(live.line_items[0].description, /11:00/);
  assert.equal((await api().post('/api/bookings').set(c.auth).send(bookingBody({ duration_hours: 2 }))).status, 201); // 09:00-11:00 is free again
});

test('a clash leaves a booking exactly where it was', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  const one = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  await api().post('/api/bookings').set(c.auth).send(bookingBody({ start_time: '14:00' }));
  const res = await api().patch(`/api/admin/bookings/${one}`).set(staff.auth).send({ start_time: '12:00' });
  assert.equal(res.status, 409);
  const b = await Booking.findOne({ reference_code: one });
  assert.equal(b.start_time, '09:00');
  assert.equal(await BookingSlot.countDocuments({ booking: b._id }), 8);
});

test('a paid booking can move at the same price but not change price; its invoice is kept', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  await api().patch(`/api/admin/bookings/${ref}/status`).set(staff.auth).send({ payment_status: 'paid' });
  const patch = (body) => api().patch(`/api/admin/bookings/${ref}`).set(staff.auth).send(body);
  assert.equal((await patch({ duration_hours: 8 })).status, 409);
  assert.equal((await patch({ booking_date: day(5) })).status, 200);
  const invs = await Invoice.find();
  assert.equal(invs.length, 1);
  assert.equal(invs[0].status, 'paid');
  assert.match(invs[0].notes, /Moved from/);
});

test('cancelling a paid booking flags the refund, and only finance can record it', async () => {
  const staff = await makeUser('staff_admin');
  const boss = await makeUser('super_admin');
  const c = await makeUser();
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  const patch = (who, body) => api().patch(`/api/admin/bookings/${ref}/status`).set(who.auth).send(body);
  await patch(staff, { payment_status: 'paid' });
  const cancelled = await patch(staff, { status: 'cancelled', reason: 'Power outage' });
  assert.equal(cancelled.body.refund_due, true);
  assert.equal(cancelled.body.status_reason, 'Power outage');
  assert.equal((await patch(staff, { payment_status: 'refunded' })).status, 409);
  assert.equal((await patch(boss, { payment_status: 'refunded' })).status, 409);
  assert.equal((await api().get('/api/admin/dashboard').set(staff.auth)).body.queue.refunds_due.length, 1);
  assert.equal((await api().get('/api/invoices/summary').set(boss.auth)).body.refunds_due_count, 1);
  const inv = await Invoice.findOne();
  const refund = await api().post(`/api/invoices/${inv.invoice_number}/refund`).set(boss.auth).send({ amount: 167.2, reason: 'Power outage' });
  assert.equal(refund.status, 201);
  assert.equal((await api().get('/api/admin/dashboard').set(staff.auth)).body.queue.refunds_due.length, 0);
});

test('the dashboard is empty on an empty system and real afterwards', async () => {
  const staff = await makeUser('staff_admin');
  const get = async () => (await api().get('/api/admin/dashboard').set(staff.auth)).body;
  const empty = await get();
  assert.equal(empty.today.bookings.length + empty.tomorrow.bookings.length, 0);
  assert.ok(Object.values(empty.queue).every((l) => l.length === 0));
  const c = await makeUser();
  await api().post('/api/bookings').set(c.auth).send(bookingBody({ booking_date: day(1) }));
  const now = await get();
  assert.equal(now.queue.pending_bookings.length, 1);
  assert.equal(now.tomorrow.bookings.length, 1);
});

test('"I have paid" alerts staff but never marks the booking paid', async () => {
  const c = await makeUser();
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  const res = await api().post(`/api/bookings/${ref}/payment-notice`).set(c.auth).send({ reference: 'NAB 55' });
  assert.equal(res.status, 200);
  assert.ok(res.body.payment_notified_at);
  assert.equal(res.body.payment_status, 'unpaid');
  assert.equal(res.body.access_code, undefined);
});

test('lists page through every record', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  for (let i = 0; i < 5; i++) assert.equal((await api().post('/api/bookings').set(c.auth).send(bookingBody({ booking_date: day(3 + i) }))).status, 201);
  const page = (n) => api().get(`/api/admin/bookings?page=${n}&limit=2&sort=oldest`).set(staff.auth);
  const all = [...(await page(1)).body.items, ...(await page(2)).body.items, ...(await page(3)).body.items];
  assert.equal(new Set(all.map((b) => b.id)).size, 5);
  assert.equal((await page(1)).body.pages, 3);
  assert.equal((await api().get(`/api/admin/bookings?page=1&from=${day(4)}&to=${day(5)}`).set(staff.auth)).body.total, 2);
  assert.ok(Array.isArray((await api().get('/api/admin/bookings').set(staff.auth)).body)); // older clients
});

test('reports add up, and exported text cannot run as a spreadsheet formula', async () => {
  const boss = await makeUser('super_admin');
  const c = await makeUser('hirer', { full_name: '=HYPERLINK("http://evil")' });
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  await api().patch(`/api/admin/bookings/${ref}/status`).set(boss.auth).send({ payment_status: 'paid' });
  const r = (await api().get(`/api/admin/reports?from=${day(0)}&to=${day(9)}`).set(boss.auth)).body;
  assert.equal(r.bookings.hours, 4);
  assert.equal(r.bookings.utilisation_percent, 1.7); // 4 of 240 open hours
  assert.equal(r.income.net, 167.2);
  assert.equal(r.series.length, 10);
  assert.equal(r.series.reduce((s, x) => s + x.income, 0), 167.2);
  const csv = await api().get(`/api/admin/reports/bookings.csv?from=${day(0)}&to=${day(9)}`).set(boss.auth);
  assert.match(csv.headers['content-type'], /text\/csv/);
  assert.ok(csv.text.includes(`"'=HYPERLINK(""http://evil"")"`));
  assert.equal((await api().get(`/api/admin/reports?from=${day(9)}&to=${day(0)}`).set(boss.auth)).status, 400);
});

test('settings: nonsense is refused, changes are audited with before and after', async () => {
  const staff = await makeUser('staff_admin');
  const put = (body) => api().put('/api/admin/config').set(staff.auth).send(body);
  assert.equal((await put({ operating_hours_start: '18:00', operating_hours_end: '09:00' })).status, 400);
  assert.equal((await put({ packages: [{ hours: 2, price: 1 }, { hours: 2, price: 2 }] })).status, 400);
  assert.equal((await put({ min_rental_hours: 0.5 })).status, 400);
  assert.equal((await put({ hourly_rental_rate: 41 })).status, 200);
  const log = await AuditLog.findOne({ action: 'settings.updated' }).lean();
  assert.deepEqual(log.changes, { hourly_rental_rate: { from: 38, to: 41 } });
});

test('audit entries hide door codes and cannot be edited or deleted', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  await api().patch(`/api/admin/bookings/${ref}/status`).set(staff.auth).send({ access_code: '987654' });
  assert.ok(!JSON.stringify(await AuditLog.find().lean()).includes('987654'));
  await assert.rejects(AuditLog.updateOne({}, { summary: 'x' }), /cannot be changed/);
  await assert.rejects(AuditLog.deleteMany({}), /cannot be changed/);
});

test('super admin: invite staff, limit permissions, disable, and never lock everyone out', async () => {
  const boss = await makeUser('super_admin');
  const made = await api().post('/api/superadmin/staff').set(boss.auth).send({ full_name: 'New Person', email: 'new@example.test', role: 'staff_admin', permissions: ['enquiries'] });
  assert.equal(made.status, 201);
  assert.equal(made.body.invite.emailed, false); // no email channel in tests: the link is shown once instead
  const token = made.body.invite.link.split('token=')[1];
  const weak = await api().post('/api/auth/reset-password').send({ token, new_password: 'elevenchars' });
  assert.equal(weak.status, 400); // staff need 12+
  const set = await api().post('/api/auth/reset-password').send({ token, new_password: 'seven purple otters' });
  assert.equal(set.status, 200);
  const auth = { Authorization: `Bearer ${set.body.access_token}` };
  assert.equal((await api().get('/api/admin/enquiries').set(auth)).status, 200);
  assert.equal((await api().get('/api/admin/bookings').set(auth)).status, 403);

  const id = made.body.staff.id;
  const patch = (who, target, body) => api().patch(`/api/superadmin/staff/${target}`).set(who.auth).send(body);
  await patch(boss, id, { permissions: ['enquiries', 'bookings'] });
  assert.equal((await api().get('/api/admin/bookings').set(auth)).status, 200);
  assert.equal((await patch(boss, id, { disabled: true })).body.staff.disabled, true);
  assert.equal((await api().get('/api/admin/enquiries').set(auth)).status, 401);
  assert.equal((await api().post('/api/admin/login').send({ username: 'new@example.test', password: 'seven purple otters' })).status, 403);

  assert.equal((await patch(boss, boss.user._id, { role: 'staff_admin' })).status, 409);
  assert.equal((await patch(boss, boss.user._id, { disabled: true })).status, 409);
  const customer = await makeUser();
  assert.equal((await patch(boss, customer.user._id, { role: 'super_admin' })).status, 404); // customers are not staff
  const logs = await api().get('/api/superadmin/audit-logs?action=staff').set(boss.auth);
  assert.ok(logs.body.items.length >= 3);
});

test('two super admins removing each other at once leaves one', async () => {
  for (let i = 0; i < 3; i++) {
    await reset();
    const a = await makeUser('super_admin');
    const b = await makeUser('super_admin');
    await Promise.all([
      api().patch(`/api/superadmin/staff/${b.user._id}`).set(a.auth).send({ disabled: true }),
      api().patch(`/api/superadmin/staff/${a.user._id}`).set(b.auth).send({ role: 'staff_admin' }),
    ]);
    assert.ok((await User.countDocuments({ role: 'super_admin', disabled_at: null })) >= 1);
  }
});

test('disabling a customer ends their session and blocks sign-in', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  assert.equal((await api().patch(`/api/admin/users/${c.user._id}`).set(staff.auth).send({ disabled: true, reason: 'Unpaid damage' })).status, 200);
  assert.equal((await api().get('/api/auth/me').set(c.auth)).status, 401);
  assert.equal((await api().post('/api/auth/login').send({ email: c.user.email, password: 'correct horse battery' })).status, 403);
  assert.equal((await api().patch(`/api/admin/users/${staff.user._id}`).set(staff.auth).send({ disabled: true })).status, 404);
});

test('past confirmed bookings complete themselves; unpaid or future ones do not', async () => {
  const staff = await makeUser('staff_admin');
  const c = await makeUser();
  const refs = [];
  for (const d of [3, 4]) {
    const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody({ booking_date: day(d) }))).body.reference_code;
    await api().patch(`/api/admin/bookings/${ref}/status`).set(staff.auth).send({ payment_status: 'paid' });
    refs.push(ref);
  }
  await Booking.updateOne({ reference_code: refs[0] }, { start_at: new Date(Date.now() - 40 * 3600000), end_at: new Date(Date.now() - 36 * 3600000) });
  assert.equal(await autoComplete(), 1);
  assert.equal((await Booking.findOne({ reference_code: refs[0] })).status, 'completed');
  assert.equal((await Booking.findOne({ reference_code: refs[1] })).status, 'confirmed');
});

test('reminders are refused honestly when email is not set up; part refunds never drift on GST', async () => {
  const boss = await makeUser('super_admin');
  const c = await makeUser();
  const ref = (await api().post('/api/bookings').set(c.auth).send(bookingBody())).body.reference_code;
  await api().patch(`/api/admin/bookings/${ref}/status`).set(boss.auth).send({ status: 'approved' });
  const inv = await Invoice.findOne();
  assert.equal((await api().post(`/api/invoices/${inv.invoice_number}/remind`).set(boss.auth)).status, 409);
  await api().patch(`/api/invoices/${inv.invoice_number}/status`).set(boss.auth).send({ status: 'paid' });
  for (const amount of [33.33, 33.33, 33.33, 67.21]) {
    assert.equal((await api().post(`/api/invoices/${inv.invoice_number}/refund`).set(boss.auth).send({ amount, reason: 'Part refund' })).status, 201);
  }
  const done = await Invoice.findOne();
  assert.equal(done.refunded_cents, done.total_inc_gst_cents);
  assert.equal(done.refunded_gst_cents, done.gst_cents);
});
