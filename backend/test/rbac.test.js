/** Calls every route as every kind of user, so a missing or wrong guard fails the build. */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, reset, makeUser, api, bookingBody } = require('./helpers');
const router = require('../src/routes');
const { PERMISSION_KEYS } = require('../src/config/permissions');
const User = require('../src/models/User');

before(setup);
after(teardown);
beforeEach(reset);

const PUBLIC = new Set([
  'GET /health', 'GET /config', 'GET /availability', 'GET /availability/check', 'GET /month-availability', 'GET /storage/availability',
  'POST /enquiries', 'POST /auth/signup', 'POST /auth/login', 'POST /auth/forgot-password', 'POST /auth/reset-password', 'POST /auth/verify-email',
  'POST /admin/login', 'POST /superadmin/login',
]);

// The permission each staff route needs. A new staff route must be added here on purpose.
const STAFF = {
  'GET /admin/dashboard': null,
  'GET /admin/dashboard-stats': 'reports',
  'GET /admin/calendar': 'bookings',
  'GET /admin/bookings': 'bookings',
  'POST /admin/bookings': 'bookings',
  'PATCH /admin/bookings/:id': 'bookings',
  'PATCH /admin/bookings/:id/status': 'bookings',
  'DELETE /admin/bookings/:id': 'bookings',
  'GET /admin/blocked-slots': 'availability',
  'POST /admin/blocked-slots': 'availability',
  'DELETE /admin/blocked-slots/:id': 'availability',
  'PUT /admin/config': 'settings',
  'GET /admin/enquiries': 'enquiries',
  'PATCH /admin/enquiries/:id/status': 'enquiries',
  'GET /admin/storage-bays': 'storage',
  'GET /admin/storage-bookings': 'storage',
  'PATCH /admin/storage-bookings/:refCode/status': 'storage',
  'GET /admin/users': 'customers',
  'GET /admin/users/:userId': 'customers',
  'PATCH /admin/users/:userId': 'customers',
  'GET /admin/users/:userId/documents/:kind': 'customers',
  'GET /admin/reports': 'reports',
  'GET /admin/reports/bookings.csv': 'reports',
};

const routes = () =>
  router.stack.filter((l) => l.route).map((l) => {
    const method = Object.keys(l.route.methods)[0].toUpperCase();
    return { key: `${method} ${l.route.path}`, method: method.toLowerCase(), path: `/api${l.route.path}`.replace(/:[a-zA-Z]+/g, '0123456789abcdef01234567') };
  });
const call = (r, auth) => {
  const q = api()[r.method](r.path);
  if (auth) q.set(auth);
  return r.method === 'get' ? q : q.send({});
};
const isSuperOnly = (key) => / \/(invoices|superadmin)/.test(key) && !PUBLIC.has(key);

test('every route is public on purpose, or refuses anonymous callers', async () => {
  for (const r of routes()) {
    const { status } = await call(r);
    if (PUBLIC.has(r.key)) assert.ok(status !== 403 && (status !== 401 || r.key.includes('login')), `${r.key} answered ${status}`);
    else assert.equal(status, 401, `${r.key} answered ${status} without a login`);
  }
});

test('customers are refused on every staff and super admin route', async () => {
  const { auth } = await makeUser('hirer');
  const targets = routes().filter((r) => r.key in STAFF || isSuperOnly(r.key));
  assert.ok(targets.length >= 40);
  for (const r of targets) assert.equal((await call(r, auth)).status, 403, r.key);
});

test('every /admin route is listed with the permission it needs', () => {
  for (const r of routes()) if (/ \/admin\//.test(r.key) && !PUBLIC.has(r.key)) assert.ok(r.key in STAFF, `${r.key} is missing from the RBAC table`);
});

test('staff can use exactly the routes their permissions allow, and never super admin routes', async () => {
  for (const perm of PERMISSION_KEYS) {
    const { auth } = await makeUser('staff_admin', { permissions: [perm] });
    for (const r of routes().filter((x) => x.key in STAFF)) {
      const { status } = await call(r, auth);
      const allowed = STAFF[r.key] === null || STAFF[r.key] === perm;
      if (allowed) assert.notEqual(status, 403, `${perm} should reach ${r.key}`);
      else assert.equal(status, 403, `${perm} must not reach ${r.key}`);
    }
    for (const r of routes().filter((x) => isSuperOnly(x.key))) assert.equal((await call(r, auth)).status, 403, `${perm} must not reach ${r.key}`);
  }
});

test('staff created before permissions existed keep full staff access; an empty list means none', async () => {
  const legacy = await makeUser('staff_admin');
  await User.collection.updateOne({ _id: legacy.user._id }, { $unset: { permissions: '' } });
  assert.equal((await api().get('/api/admin/bookings').set(legacy.auth)).status, 200);
  assert.equal((await api().get('/api/auth/me').set(legacy.auth)).body.permissions.length, PERMISSION_KEYS.length);
  const none = await makeUser('staff_admin', { permissions: [] });
  assert.equal((await api().get('/api/admin/bookings').set(none.auth)).status, 403);
  assert.equal((await api().get('/api/admin/dashboard').set(none.auth)).status, 200);
});

test('recording a payment needs the payments permission as well', async () => {
  const customer = await makeUser();
  const booker = await makeUser('staff_admin', { permissions: ['bookings'] });
  const ref = (await api().post('/api/bookings').set(customer.auth).send(bookingBody())).body.reference_code;
  assert.equal((await api().patch(`/api/admin/bookings/${ref}/status`).set(booker.auth).send({ payment_status: 'paid' })).status, 403);
  assert.equal((await api().patch(`/api/admin/bookings/${ref}/status`).set(booker.auth).send({ status: 'approved' })).status, 200);
});

test('one customer cannot read, cancel or mark another customer\'s bookings', async () => {
  const a = await makeUser();
  const b = await makeUser();
  const ref = (await api().post('/api/bookings').set(a.auth).send(bookingBody())).body.reference_code;
  assert.equal((await api().get(`/api/bookings/${ref}`).set(b.auth)).status, 404);
  assert.equal((await api().post(`/api/bookings/${ref}/cancel`).set(b.auth)).status, 404);
  assert.equal((await api().post(`/api/bookings/${ref}/payment-notice`).set(b.auth).send({})).status, 404);
});

test('staff without the bookings permission cannot open a booking through the customer route', async () => {
  const a = await makeUser();
  const staff = await makeUser('staff_admin', { permissions: ['enquiries'] });
  const ref = (await api().post('/api/bookings').set(a.auth).send(bookingBody())).body.reference_code;
  assert.equal((await api().get(`/api/bookings/${ref}`).set(staff.auth)).status, 404);
});

test('signup cannot set a role or permissions', async () => {
  const res = await api().post('/api/auth/signup').send({ full_name: 'Mallory', email: 'm@example.test', password: 'seven purple otters', terms_accepted: true, role: 'super_admin', permissions: ['bookings'] });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'hirer');
});
