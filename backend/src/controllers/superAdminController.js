/** Super admin only: staff accounts, the audit log and system health. */
const crypto = require('crypto');
const mongoose = require('mongoose');
const env = require('../config/env');
const { PERMISSIONS } = require('../config/permissions');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const OutboxJob = require('../models/OutboxJob');
const Counter = require('../models/Counter');
const outbox = require('../services/outboxService');
const audit = require('../services/auditService');
const { email: emailJob } = require('../services/syncPayloads');
const { withTxn } = require('../services/bookingService');
const { isDbUp } = require('../config/db');
const { sha256 } = require('../utils/secretBox');
const { paginate, searchFilter } = require('../utils/paginate');
const { asyncHandler, conflict, notFound } = require('../utils/httpError');

const STAFF = ['staff_admin', 'super_admin'];
const LINK_HOURS = 72;

const findStaff = async (id, session) => {
  const user = mongoose.isValidObjectId(id) ? await User.findOne({ _id: id, role: { $in: STAFF } }).session(session || null) : null;
  if (!user) throw notFound('Staff account not found.');
  return user;
};

const notSelf = (req, user) => {
  if (String(user._id) === String(req.user._id)) throw conflict('You cannot change your own access. Ask another super admin.');
};

/**
 * One-time link to choose a password. Emailed when email is set up; otherwise
 * returned once so the super admin can pass it on. Only its hash is stored.
 */
const issuePasswordLink = async (user, template, invitedBy) => {
  const token = crypto.randomBytes(32).toString('hex');
  user.reset_token_hash = sha256(token);
  user.reset_token_expires = new Date(Date.now() + LINK_HOURS * 3600 * 1000);
  await user.save();
  const link = `${env.APP_URL}/#reset-password?token=${token}`;
  if (!env.hasEmailChannel) return { emailed: false, link, expires_in_hours: LINK_HOURS };
  await outbox.enqueue('send_email', emailJob(user.email, template, { full_name: user.full_name, link, invited_by: invitedBy }));
  return { emailed: true, expires_in_hours: LINK_HOURS };
};

const listStaff = asyncHandler(async (req, res) => {
  const list = await User.find({ role: { $in: STAFF } }).sort({ createdAt: 1 }).limit(500);
  res.json({ staff: list.map((u) => u.toSafeJSON()), permissions: PERMISSIONS, two_factor_required: env.REQUIRE_ADMIN_2FA });
});

const createStaff = asyncHandler(async (req, res) => {
  const { full_name, email, role, permissions } = req.body;
  if (await User.exists({ email })) throw conflict('An account with this email already exists. Staff need their own email address.');
  const user = await User.create({
    full_name,
    email,
    role,
    permissions: role === 'staff_admin' ? permissions : undefined,
    password: crypto.randomBytes(32).toString('hex'), // unusable until they choose their own
    terms_accepted_at: new Date(),
    terms_version: 'staff',
  });
  const invite = await issuePasswordLink(user, 'staff_invite', req.user.full_name);
  await audit.record(req, { action: 'staff.created', entity_type: 'staff', entity_id: user._id, summary: `Added ${full_name} as ${role === 'super_admin' ? 'super admin' : 'staff'}`, changes: audit.diff({}, user.toObject(), ['role', 'permissions']) });
  res.status(201).json({ staff: user.toSafeJSON(), invite });
});

const updateStaff = asyncHandler(async (req, res) => {
  const { full_name, role, permissions, disabled } = req.body;
  const FIELDS = ['full_name', 'role', 'permissions', 'disabled_at'];
  const { user, before } = await withTxn(async (session) => {
    // Every staff change writes this counter, so two super admins removing each other cannot both succeed.
    await Counter.next('staff_changes', session);
    const target = await findStaff(req.params.id, session);
    if (role !== undefined || permissions !== undefined || disabled !== undefined) notSelf(req, target);
    const snapshot = target.toObject();
    if (full_name) target.full_name = full_name;
    if (role) target.role = role;
    if (permissions) target.permissions = permissions;
    if (target.role === 'super_admin') target.permissions = undefined;
    if (disabled !== undefined) target.disabled_at = disabled ? target.disabled_at || new Date() : undefined;
    // Access changed: end their open sessions so nothing keeps the old rights.
    if (role || disabled) target.token_version = (target.token_version || 0) + 1;
    await target.save({ session });
    if (!(await User.exists({ role: 'super_admin', disabled_at: null }).session(session))) {
      throw conflict('There must always be at least one active super admin.');
    }
    return { user: target, before: snapshot };
  });
  const changes = audit.diff(before, user.toObject(), FIELDS);
  if (changes) {
    const what = changes.disabled_at ? (user.disabled_at ? 'Disabled' : 'Re-enabled') : 'Changed';
    await audit.record(req, { action: changes.disabled_at ? `staff.${user.disabled_at ? 'disabled' : 'enabled'}` : 'staff.updated', entity_type: 'staff', entity_id: user._id, summary: `${what} the staff account of ${user.full_name}`, changes });
  }
  res.json({ staff: user.toSafeJSON() });
});

const resetStaffPassword = asyncHandler(async (req, res) => {
  const user = await findStaff(req.params.id);
  notSelf(req, user);
  if (user.disabled_at) throw conflict('Enable this account first.');
  const invite = await issuePasswordLink(user, 'password_reset', req.user.full_name);
  await audit.record(req, { action: 'staff.password_link', entity_type: 'staff', entity_id: user._id, summary: `Created a new password link for ${user.full_name}` });
  res.json({ staff: user.toSafeJSON(), invite });
});

/** For a lost phone. They sign in with their password and set up a new authenticator. */
const resetStaff2fa = asyncHandler(async (req, res) => {
  const user = await findStaff(req.params.id);
  notSelf(req, user);
  user.set({ totp_enabled: false, totp_secret: undefined, totp_pending_secret: undefined, totp_last_step: -1, token_version: (user.token_version || 0) + 1 });
  await user.save();
  await audit.record(req, { action: 'staff.2fa_reset', entity_type: 'staff', entity_id: user._id, summary: `Reset two-factor authentication for ${user.full_name}` });
  res.json({ staff: user.toSafeJSON() });
});

const listAuditLogs = asyncHandler(async (req, res) => {
  const { page = 1, limit, search, action, actor } = req.validatedQuery;
  const filter = searchFilter(search, ['summary', 'entity_id', 'actor.name', 'actor.email']);
  if (action) filter.action = new RegExp(`^${action.replace(/\./g, '\\.')}`);
  if (actor) filter['actor.id'] = actor;
  res.json(await paginate(AuditLog, filter, { sort: { at: -1 }, page, limit, shape: (l) => l.map((a) => a.toPublicShape()) }));
});

const getSystem = asyncHandler(async (req, res) => {
  const [counts, failed, oldest] = await Promise.all([
    OutboxJob.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    OutboxJob.find({ status: 'failed' }).sort({ updatedAt: -1 }).limit(50).lean(),
    OutboxJob.findOne({ status: 'pending' }).sort({ createdAt: 1 }).lean(),
  ]);
  const n = (s) => counts.find((c) => c._id === s)?.n || 0;
  res.json({
    database: isDbUp() ? 'up' : 'down',
    environment: env.NODE_ENV,
    uptime_seconds: Math.round(process.uptime()),
    checks: [
      { key: 'email', label: 'Email sending', ok: env.hasEmailChannel, detail: env.SMTP_URL ? 'SMTP' : env.hasEmailChannel ? 'Google Apps Script' : 'Not set up: customers and staff receive no emails (SMTP_URL)' },
      { key: 'payment_details', label: 'Bank details shown to customers', ok: Boolean(env.paymentDetails), detail: env.paymentDetails ? 'Set' : 'Not set: customers cannot see how to pay (PAYMENT_*)' },
      { key: 'seller_abn', label: 'ABN for tax invoices', ok: Boolean(env.seller.abn), detail: env.seller.abn ? 'Set' : 'Not set: bookings cannot be approved (SELLER_ABN)' },
      { key: 'staff_2fa', label: 'Two-factor required for staff', ok: env.REQUIRE_ADMIN_2FA, detail: env.REQUIRE_ADMIN_2FA ? 'Required' : 'Optional (REQUIRE_ADMIN_2FA)' },
      { key: 'staff_notify', label: 'Staff email alerts for new requests', ok: Boolean(env.ADMIN_NOTIFY_EMAIL && env.hasEmailChannel), detail: env.ADMIN_NOTIFY_EMAIL ? 'Set' : 'Not set (ADMIN_NOTIFY_EMAIL)' },
      { key: 'error_alerts', label: 'Error alerts', ok: Boolean(env.ALERT_WEBHOOK_URL), detail: env.ALERT_WEBHOOK_URL ? 'Set' : 'Not set (ALERT_WEBHOOK_URL)' },
      { key: 'sheets', label: 'Google Sheets copy', ok: Boolean(env.GOOGLE_SHEET_WEBHOOK_URL), optional: true, detail: env.GOOGLE_SHEET_WEBHOOK_URL ? 'Set' : 'Off (optional)' },
      { key: 'assistant', label: 'AI finance assistant', ok: Boolean(env.GEMINI_API_KEY), optional: true, detail: env.GEMINI_API_KEY ? env.GEMINI_MODEL : 'Off: built-in summaries are used (optional)' },
    ],
    outbox: {
      pending: n('pending') + n('processing'),
      failed: n('failed'),
      delivered_last_30_days: n('done'),
      oldest_pending_at: oldest?.createdAt?.toISOString() || null,
      failed_jobs: failed.map((j) => ({
        id: String(j._id),
        type: j.type,
        template: j.payload?.template,
        to: j.type === 'send_email' ? (j.scrubbed ? j.payload?.to : outbox.maskEmail(j.payload?.to)) : undefined,
        attempts: j.attempts,
        error: j.last_error,
        failed_at: j.updatedAt?.toISOString(),
        can_retry: !j.scrubbed,
      })),
    },
  });
});

const retryOutbox = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (id && !mongoose.isValidObjectId(id)) throw notFound('Job not found.');
  const retried = await outbox.retryFailed(id);
  if (id && !retried) throw conflict('That message can no longer be sent again.');
  await audit.record(req, { action: 'system.outbox_retried', entity_type: 'system', summary: `Queued ${retried} failed message(s) again` });
  res.json({ success: true, retried });
});

module.exports = { listStaff, createStaff, updateStaff, resetStaffPassword, resetStaff2fa, listAuditLogs, getSystem, retryOutbox };
