/**
 * Optional error alerts. Set ALERT_WEBHOOK_URL to a Slack/Teams/Discord-style
 * incoming webhook that accepts {"text": "..."}. At most one message a minute,
 * with no customer data: only the kind of failure, the route and a request id
 * to look up in the logs.
 */
const env = require('../config/env');
const logger = require('../utils/logger');

const MIN_GAP_MS = 60 * 1000;
let lastSent = 0;
let suppressed = 0;

const alert = (text) => {
  if (!env.ALERT_WEBHOOK_URL) return;
  const now = Date.now();
  if (now - lastSent < MIN_GAP_MS) {
    suppressed += 1;
    return;
  }
  const extra = suppressed ? ` (+${suppressed} more since the last alert)` : '';
  lastSent = now;
  suppressed = 0;
  fetch(env.ALERT_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `[Daily Drop API] ${text}${extra}` }),
    signal: AbortSignal.timeout(5000),
  }).catch((err) => logger.warn('[alert] webhook failed', err.message));
};

module.exports = { alert };
