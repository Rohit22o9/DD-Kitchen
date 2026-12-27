/**
 * Everything the browser tests need, on this machine only: a throwaway MongoDB
 * replica set, the real API, and a mail catcher. Nothing is kept afterwards.
 */
const http = require('node:http');
const path = require('node:path');

const backend = path.resolve(__dirname, '../../backend');
const fromBackend = (name) => require(require.resolve(name, { paths: [backend] }));
const { MongoMemoryReplSet } = fromBackend('mongodb-memory-server');
const { SMTPServer } = fromBackend('smtp-server');
const { WEB, API_PORT, SMTP_PORT, MAIL_PORT, STAFF, DIRECTOR } = require('./settings.cjs');

const inbox = [];
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  onData(stream, session, done) {
    const chunks = [];
    stream.on('data', (c) => chunks.push(c));
    stream.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').replace(/=\r?\n/g, '').replace(/=3D/g, '=');
      inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), text });
      done();
    });
  },
});

(async () => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  Object.assign(process.env, {
    NODE_ENV: 'test', // no request limits: every test comes from one address. The limits have their own API tests.
    PORT: String(API_PORT),
    MONGODB_URI: db.getUri('dd_e2e'),
    JWT_SECRET: 'e2e-only-secret-0123456789-0123456789-012345',
    CORS_ORIGINS: WEB,
    APP_URL: WEB,
    SMTP_URL: `smtp://127.0.0.1:${SMTP_PORT}`,
    OUTBOX_POLL_MS: '300',
    SELLER_ABN: '51 824 753 556',
    PAYMENT_ACCOUNT_NAME: 'Test Kitchens Pty Ltd',
    PAYMENT_BSB: '000-000',
    PAYMENT_ACCOUNT_NUMBER: '00000000',
    PAYMENT_PAYID: 'payments@example.test',
    GEMINI_API_KEY: '',
    GOOGLE_SHEET_WEBHOOK_URL: '',
    ALERT_WEBHOOK_URL: '',
  });
  await new Promise((r) => smtp.listen(SMTP_PORT, '127.0.0.1', r));

  const { connectDB } = require(path.join(backend, 'src/config/db'));
  const User = require(path.join(backend, 'src/models/User'));
  await connectDB();
  for (const [account, role] of [[STAFF, 'staff_admin'], [DIRECTOR, 'super_admin']]) {
    await User.create({ full_name: account.name, email: account.email, password: account.password, role, terms_accepted_at: new Date(), email_verified_at: new Date() });
  }
  require(path.join(backend, 'src/server.js'));

  http
    .createServer((req, res) => {
      const to = new URL(req.url, 'http://x').searchParams.get('to');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(inbox.filter((m) => m.to.includes(to)).map((m) => m.text)));
    })
    .listen(MAIL_PORT, '127.0.0.1');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
