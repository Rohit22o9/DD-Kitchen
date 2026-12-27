const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');

const SECRET_FIELDS = /password|secret|token|access_code|otp/i;

/** Field-by-field difference between two plain objects, with secrets hidden. */
const diff = (before, after, fields) => {
  const out = {};
  for (const f of fields) {
    const a = before?.[f];
    const b = after?.[f];
    if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue;
    out[f] = SECRET_FIELDS.test(f) ? { from: '(hidden)', to: '(hidden)' } : { from: a ?? null, to: b ?? null };
  }
  return Object.keys(out).length ? out : undefined;
};

/**
 * Record a staff action. Called after the action has succeeded. A failure to
 * write is logged as an error (which can raise an alert) but does not undo the
 * action the person already completed.
 */
const record = async (req, { action, entity_type, entity_id, summary, changes, actor }) => {
  const who = actor || req.user;
  try {
    await AuditLog.create({
      actor: who ? { id: who._id, name: who.full_name, email: who.email, role: who.role } : undefined,
      action,
      entity_type: entity_type || '',
      entity_id: entity_id ? String(entity_id) : '',
      summary: String(summary).slice(0, 500),
      changes,
      ip: req.ip || '',
      request_id: req.id || '',
    });
  } catch (err) {
    logger.error('[audit] could not write entry', { action, request_id: req.id, error: err.message });
  }
};

module.exports = { record, diff };
