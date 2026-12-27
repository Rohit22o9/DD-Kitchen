/** Limits, sessions, password rules and what is kept after an email is sent. */
process.env.TEST_RATE_LIMITS = 'true';
process.env.SMTP_URL = 'smtp://127.0.0.1:9'; // nothing listens here
process.env.ADMIN_NOTIFY_EMAIL = 'team@example.test';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, reset, makeUser, api, bookingBody } = require('./helpers');
const OutboxJob = require('../src/models/OutboxJob');
const outbox = require('../src/services/outboxService');
const { clean } = require('../src/utils/logger');
const { passwordProblem } = require('../src/utils/passwordPolicy');

before(setup);
after(teardown);
beforeEach(reset);

test('login guessing is limited, and spaces or capitals in the email do not reset the count', async () => {
  const { user } = await makeUser();
  const variants = [user.email, ` ${user.email}`, `${user.email}  `, user.email.toUpperCase()];
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await api().post('/api/auth/login').send({ email: variants[i % 4], password: 'wrong' })).status);
  assert.deepEqual(codes.slice(0, 10), Array(10).fill(401));
  assert.deepEqual(codes.slice(10), [429, 429]);
});

test('signing out ends that session on the server and leaves others alone', async () => {
  const { user } = await makeUser();
  const login = async () => ({ Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: user.email, password: 'correct horse battery' })).body.access_token}` });
  const a = await login();
  const b = await login();
  assert.equal((await api().post('/api/auth/logout').set(a)).status, 200);
  assert.equal((await api().get('/api/auth/me').set(a)).status, 401);
  assert.equal((await api().get('/api/auth/me').set(b)).status, 200);
  await api().post('/api/auth/logout-all').set(b);
  assert.equal((await api().get('/api/auth/me').set(b)).status, 401);
});

test('password rules', () => {
  const who = { email: 'samantha@example.test', full_name: 'Samantha Jones' };
  for (const bad of ['short', 'Password123!', 'P@ssw0rd2026', '12345678901', 'aaaaaaaaaaaa', 'dailydrop2026', 'samantha-rocks', 'SamanthaJones9', 'x'.repeat(73)]) assert.ok(passwordProblem(bad, who), bad);
  assert.equal(passwordProblem('seven otters', who), null);
  assert.ok(passwordProblem('elevenchars', { role: 'staff_admin' }));
});

test('emails keep no body or address after delivery, and one-time links never outlive failure', async () => {
  const { user, auth } = await makeUser();
  await api().post('/api/auth/forgot-password').send({ email: user.email });
  const job = await OutboxJob.findOne();
  assert.match(JSON.stringify(job.payload), /reset-password\?token=/);
  await OutboxJob.updateOne({ _id: job._id }, { attempts: 9 });
  await outbox.processDueJobs();
  const failed = await OutboxJob.findById(job._id);
  assert.equal(failed.status, 'failed');
  assert.ok(!/token=/.test(JSON.stringify(failed.payload)));
  assert.equal(await outbox.retryFailed(job._id), 0);

  await api().post('/api/bookings').set(auth).send(bookingBody());
  const toTeam = await OutboxJob.findOne({ 'payload.template': 'staff_new_booking' });
  assert.equal(toTeam.payload.to, 'team@example.test');
  assert.ok(!JSON.stringify(outbox.scrubPayload(toTeam)).includes('team@'));
});

test('production logs hide secrets and addresses', () => {
  const out = JSON.stringify(clean({ password: 'hunter2', note: 'sent to ana@example.test', url: 'mongodb+srv://user:pw@host/db', h: 'Bearer abc.def' }));
  for (const leak of ['hunter2', 'ana@', 'user:pw', 'abc.def']) assert.ok(!out.includes(leak), out);
});

test('injection attempts are treated as text or refused', async () => {
  const boss = await makeUser('super_admin');
  assert.equal((await api().post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } })).status, 400);
  assert.equal((await api().get('/api/admin/bookings?search[$ne]=x').set(boss.auth)).status, 400);
  assert.equal((await api().get('/api/admin/users/not-an-id').set(boss.auth)).status, 400);
  const doc = await api().get(`/api/admin/users/${boss.user._id}/documents/toObject`).set(boss.auth);
  assert.equal(doc.status, 404);
  const res = await api().get('/api/auth/me').set(boss.auth);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('the clean-up script only reports by default, then empties delivered messages and leaves waiting ones', async () => {
  const OutboxJob = require('../src/models/OutboxJob');
  const { scrubDelivered } = require('../src/scripts/scrubOutbox');
  const payload = { to: 'mia@example.test', template: 'password_reset', subject: 'Reset', html: 'https://x/#reset-password?token=secret' };
  await OutboxJob.create([{ type: 'send_email', payload, status: 'done' }, { type: 'send_email', payload, status: 'pending' }]);
  assert.deepEqual(await scrubDelivered(), { found: 1, scrubbed: 0 });
  assert.match(JSON.stringify(await OutboxJob.find({ status: 'done' }).lean()), /token=secret/);
  assert.deepEqual(await scrubDelivered({ apply: true }), { found: 1, scrubbed: 1 });
  const [done] = await OutboxJob.find({ status: 'done' }).lean();
  assert.ok(!/secret|mia@/.test(JSON.stringify(done)) && done.completed_at);
  assert.match(JSON.stringify(await OutboxJob.find({ status: 'pending' }).lean()), /token=secret/);
});
