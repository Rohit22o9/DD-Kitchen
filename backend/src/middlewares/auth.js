const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const env = require('../config/env');
const User = require('../models/User');
const RevokedToken = require('../models/RevokedToken');
const { hasPermission } = require('../config/permissions');
const { sha256 } = require('../utils/secretBox');
const { unauthorized, forbidden, HttpError } = require('../utils/httpError');

const JWT_OPTS = { issuer: 'dailydrop-api', audience: 'dailydrop-web' };

const signToken = (user) =>
  jwt.sign({ sub: user._id.toString(), role: user.role, tv: user.token_version || 0, jti: crypto.randomUUID() }, env.JWT_SECRET, {
    ...JWT_OPTS,
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
  });

const bearer = (req) => {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
};

/**
 * Resolve the bearer token to a live user record. Role, permissions, disabled
 * state and token version are always read from the database, so demoting or
 * disabling a user, or changing a password, takes effect immediately.
 */
const resolveUser = async (req) => {
  const token = bearer(req);
  if (!token) return null;

  let claims;
  try {
    claims = jwt.verify(token, env.JWT_SECRET, { ...JWT_OPTS, algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Your session is invalid or has expired. Please log in again.');
  }
  if (!claims.sub || !mongoose.isValidObjectId(claims.sub)) {
    throw unauthorized('Your session is invalid. Please log in again.');
  }
  const [user, revoked] = await Promise.all([User.findById(claims.sub), RevokedToken.exists({ token_hash: sha256(token) })]);
  if (!user || revoked || user.disabled_at || (user.token_version || 0) !== (claims.tv || 0)) {
    throw unauthorized('Your session is no longer valid. Please log in again.');
  }
  req.tokenExpiresAt = new Date(claims.exp * 1000);
  return user;
};

/** End this session only. The token stays unusable until it would have expired anyway. */
const revokeCurrentToken = (req) =>
  RevokedToken.updateOne({ token_hash: sha256(bearer(req)) }, { $setOnInsert: { expires_at: req.tokenExpiresAt } }, { upsert: true });

const requireAuth = async (req, res, next) => {
  try {
    const user = await resolveUser(req);
    if (!user) throw unauthorized();
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
};

function isAdmin(user) {
  return Boolean(user && ['staff_admin', 'super_admin'].includes(user.role));
}

const needsTwoFactorSetup = (user) => Boolean(env.REQUIRE_ADMIN_2FA && isAdmin(user) && !user.totp_enabled);

/** True when this account may act as staff right now (role, 2FA and permission). Use on routes shared with customers. */
const canActAsStaff = (user, permission) => isAdmin(user) && !needsTwoFactorSetup(user) && hasPermission(user, permission);

const guard =
  (allowed) =>
  async (req, res, next) => {
    try {
      const user = req.user || (await resolveUser(req));
      if (!user) throw unauthorized();
      req.user = user;
      if (!allowed(user)) throw forbidden();
      if (needsTwoFactorSetup(user)) {
        throw new HttpError(403, 'Set up two-factor authentication to use the staff portals.', { two_factor_setup_required: true });
      }
      next();
    } catch (err) {
      next(err);
    }
  };

const requireRole = (...roles) => guard((u) => roles.includes(u.role));
const requireAdmin = requireRole('staff_admin', 'super_admin');
const requireSuperAdmin = requireRole('super_admin');
const requirePermission = (key) => guard((u) => hasPermission(u, key));

/** Bookings need a confirmed email address when REQUIRE_EMAIL_VERIFICATION is on. */
const requireVerifiedEmail = (req, res, next) => {
  if (env.REQUIRE_EMAIL_VERIFICATION && req.user && !req.user.email_verified_at && !isAdmin(req.user)) {
    return next(new HttpError(403, 'Please confirm your email address first — check your inbox for the link.', { email_verification_required: true }));
  }
  return next();
};

module.exports = {
  signToken,
  requireAuth,
  requireRole,
  requireAdmin,
  requireSuperAdmin,
  requirePermission,
  requireVerifiedEmail,
  revokeCurrentToken,
  needsTwoFactorSetup,
  canActAsStaff,
  isAdmin,
};
