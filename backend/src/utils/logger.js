/* eslint-disable no-console */
/**
 * Readable lines in development, one JSON object per line in production (so
 * hosting log search can filter by level or request id). Values under
 * sensitive keys and anything that looks like a bearer token, connection
 * string or email address are masked before they are written.
 */
const isProd = process.env.NODE_ENV === 'production';
const silent = process.env.NODE_ENV === 'test' && !process.env.DEBUG_TEST_LOGS;

const SENSITIVE_KEY = /password|secret|token|authorization|access_code|otp|api_key|smtp_url|mongodb_uri/i;

const maskText = (s) =>
  String(s)
    .replace(/Bearer\s+[\w.-]+/gi, 'Bearer [hidden]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token hidden]')
    .replace(/((?:mongodb(?:\+srv)?|smtps?):\/\/)[^@\s/]+@/gi, '$1[hidden]@')
    .replace(/token=[a-f0-9]{16,}/gi, 'token=[hidden]')
    .replace(/([A-Z0-9._%+-])[A-Z0-9._%+-]*@([A-Z0-9.-]+\.[A-Z]{2,})/gi, '$1***@$2');

const clean = (v, depth = 0) => {
  if (v instanceof Error) return { name: v.name, message: maskText(v.message), stack: maskText(v.stack || '') };
  if (typeof v === 'string') return maskText(v);
  if (v === null || typeof v !== 'object') return v;
  if (depth > 3) return '[nested]';
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => clean(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SENSITIVE_KEY.test(k) ? '[hidden]' : clean(x, depth + 1)]));
};

const write = (level, out, args) => {
  if (silent) return;
  const time = new Date().toISOString();
  if (!isProd) {
    out(time, level.toUpperCase(), ...args);
    return;
  }
  const [first, ...rest] = args.map((a) => clean(a));
  const entry = { time, level, message: typeof first === 'string' ? first : undefined };
  const data = typeof first === 'string' ? rest : [first, ...rest];
  if (data.length) entry.data = data.length === 1 ? data[0] : data;
  out(JSON.stringify(entry));
};

module.exports = {
  info: (...a) => write('info', console.log, a),
  warn: (...a) => write('warn', console.warn, a),
  error: (...a) => write('error', console.error, a),
  clean,
};
