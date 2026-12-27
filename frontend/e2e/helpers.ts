import crypto from 'node:crypto';
import { expect, test as base, type Page } from '@playwright/test';
import settings from './settings.cjs';

export const { API, MAIL_PORT, STAFF, DIRECTOR } = settings;
export { expect };

/** Every test also fails on a script error or anything the content security policy blocks. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ context }, use) => {
      const problems: string[] = [];
      context.on('weberror', (e) => problems.push(e.error().message));
      context.on('console', (m) => {
        if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text());
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** The Perth date n days from today. */
export const day = (n: number) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

let count = 0;
export const PASSWORD = 'plenty of green basil';
export const uniqueEmail = (name = 'person') => `${name}${Date.now().toString(36)}${process.pid}${(count += 1)}@example.test`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const call = async (method: string, path: string, body?: unknown, token?: string): Promise<any> => {
  const r = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(json)}`);
  return json;
};

export interface Person {
  name: string;
  email: string;
  password: string;
  token: string;
}
export const newCustomer = async (name: string, business = ''): Promise<Person> => {
  const email = uniqueEmail(name.split(' ')[0].toLowerCase());
  const r = await call('POST', '/auth/signup', { full_name: name, business_name: business, email, password: PASSWORD, phone: '+61 400 000 000', terms_accepted: true });
  return { name, email, password: PASSWORD, token: r.access_token };
};
export const newBooking = (p: Person, n: number, start = '09:00', hours = 4) =>
  call('POST', '/bookings', { phone: '+61 400 000 000', booking_date: day(n), start_time: start, duration_hours: hours, intended_use: 'Catering and events', team_size: 2, terms_accepted: true }, p.token);

const tokens: Record<string, string> = {};
export const staffToken = async (who = STAFF) => (tokens[who.email] ||= (await call('POST', '/admin/login', { username: who.email, password: who.password })).access_token);
export const staffUpdate = async (reference: string, changes: object) => call('PATCH', `/admin/bookings/${reference}/status`, changes, await staffToken());

/** Waits for an email to `to` whose text matches. */
export const mail = async (to: string, match: RegExp): Promise<string> => {
  let found: string | undefined;
  await expect
    .poll(async () => {
      const all: string[] = await (await fetch(`http://127.0.0.1:${MAIL_PORT}/?to=${encodeURIComponent(to)}`)).json();
      found = all.find((m) => match.test(m));
      return Boolean(found);
    }, { message: `an email to ${to} matching ${match}`, timeout: 15_000 })
    .toBe(true);
  return found!;
};
export const linkIn = (text: string, route: string) => {
  const m = text.match(new RegExp(`http[^\\s"<>]*#${route}[^\\s"<>]*`));
  if (!m) throw new Error(`No #${route} link in the email`);
  return m[0].replace(/&amp;/g, '&');
};

export const dialog = (page: Page, name?: string | RegExp) => page.getByRole('dialog', name ? { name } : undefined).last();

export const customerSignIn = async (page: Page, p: Person) => {
  await page.goto('/#customer');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const d = dialog(page);
  await d.getByLabel('Email').fill(p.email);
  await d.getByLabel('Password').fill(p.password);
  await d.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: `Hello, ${p.name.split(' ')[0]}` })).toBeVisible();
};
export const staffSignIn = async (page: Page, who: { name: string; email: string; password: string } = STAFF) => {
  await page.goto('/#admin');
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: `Hello, ${who.name.split(' ')[0]}` })).toBeVisible();
};

/** The code an authenticator app would show now (RFC 6238), or `steps` periods from now. */
export const totp = (secret: string, steps = 0) => {
  const bits = [...secret.replace(/[\s=]/g, '').toUpperCase()].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + steps));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const at = h[19] & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, '0');
};
