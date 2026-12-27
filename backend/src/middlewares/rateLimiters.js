const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const env = require('../config/env');
const MongoRateLimitStore = require('./mongoRateLimitStore');

/**
 * Production uses a MongoDB-backed store so limits hold across several API
 * instances (RATE_LIMIT_STORE=mongo, the default when NODE_ENV=production).
 * If the store is unreachable, requests are allowed rather than blocked.
 *
 * Tests run with effectively no limits unless TEST_RATE_LIMITS=true.
 */
const off = env.isTest && process.env.TEST_RATE_LIMITS !== 'true';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const make = (name, windowMs, limit, message, options = {}) =>
  rateLimit({
    ...(env.rateLimitStore === 'mongo' ? { store: new MongoRateLimitStore(name), passOnStoreError: true } : {}),
    windowMs,
    limit: off ? 100000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, error: message },
    ...options,
  });

// Same clean-up as the validator, so "  A@b.c" and "a@b.c" share one counter.
const accountOf = (req) => String(req.body?.email || req.body?.username || '').trim().toLowerCase().slice(0, 254);
const userKey = (req) => (req.user ? `u:${req.user._id}` : ipKeyGenerator(req.ip));
const TOO_MANY_LOGINS = 'Too many login attempts. Try again in 15 minutes.';

module.exports = {
  globalLimiter: make('global', MINUTE, 300, 'Too many requests. Please slow down.'),
  loginLimiter: make('login', 15 * MINUTE, 10, TOO_MANY_LOGINS, { keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${accountOf(req)}` }),
  // Failed logins for one account from anywhere: slows guessing spread over many addresses.
  accountLimiter: make('account', 15 * MINUTE, 30, TOO_MANY_LOGINS, {
    keyGenerator: accountOf,
    skip: (req) => !accountOf(req),
    skipSuccessfulRequests: true,
  }),
  // Password re-entry and codes on a signed-in account.
  sensitiveLimiter: make('sensitive', 15 * MINUTE, 10, 'Too many attempts. Try again in 15 minutes.', { keyGenerator: userKey }),
  signupLimiter: make('signup', HOUR, 10, 'Too many sign-ups from this network. Try again later.'),
  emailLimiter: make('email', HOUR, 5, 'Too many emails requested. Try again later.', {
    keyGenerator: (req) => (req.user ? userKey(req) : `${ipKeyGenerator(req.ip)}:${accountOf(req)}`),
  }),
  bookingLimiter: make('booking', HOUR, 30, 'Too many booking requests. Try again later.', { keyGenerator: userKey }),
  uploadLimiter: make('upload', HOUR, 20, 'Too many uploads. Try again later.', { keyGenerator: userKey }),
  enquiryLimiter: make('enquiry', HOUR, 10, 'Too many enquiries. Try again later.'),
  aiLimiter: make('ai', HOUR, 30, 'AI assistant limit reached. Try again later.', { keyGenerator: userKey }),
};
