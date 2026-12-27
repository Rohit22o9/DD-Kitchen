import type { Browser } from '@playwright/test';
import { API, call, customerSignIn, day, expect, newCustomer, staffToken, test } from './helpers';

// Dates used here: 70 to 79 days ahead.

const ready = async (browser: Browser, name: string) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await customerSignIn(page, await newCustomer(name));
  await page.goto('/#book');
  const picker = page.locator('#top section').first();
  await picker.getByLabel('Date').fill(day(70));
  await picker.getByLabel('Start (Perth)').selectOption('09:00');
  const book = page.locator('#book');
  await book.getByRole('button', { name: 'Continue' }).click();
  await book.getByRole('checkbox').check();
  await expect(book.getByRole('button', { name: 'Send request' })).toBeEnabled();
  return { context, book };
};

test('two people send the same time at the same moment: one gets it, the other is told', async ({ browser }) => {
  const people = await Promise.all([ready(browser, 'Ann First'), ready(browser, 'Ben Second')]);
  await Promise.all(people.map((p) => p.book.getByRole('button', { name: 'Send request' }).click()));
  const outcome = (b: (typeof people)[number]['book']) =>
    Promise.race([
      b.getByRole('heading', { name: 'Request sent' }).waitFor().then(() => 'sent'),
      b.getByRole('alert').first().waitFor().then(() => 'refused'),
    ]);
  expect((await Promise.all(people.map((p) => outcome(p.book)))).sort()).toEqual(['refused', 'sent']);
  await Promise.all(people.map((p) => p.context.close()));
});

test('25 requests at once for overlapping times leave no overlap', async () => {
  const people = await Promise.all(Array.from({ length: 5 }, (_, i) => newCustomer(`Racer ${i}`)));
  const starts = ['08:00', '09:30', '10:00', '11:30', '12:00'];
  const results = await Promise.all(
    people.flatMap((p) =>
      starts.map((start_time) =>
        fetch(`${API}/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.token}` },
          body: JSON.stringify({ phone: '+61 400 000 000', booking_date: day(71), start_time, duration_hours: 3, intended_use: 'Baking and pastry', team_size: 1, terms_accepted: true }),
        }).then((r) => r.status)
      )
    )
  );
  expect(results.every((s) => s === 201 || s === 409)).toBe(true);
  const list = await call('GET', `/admin/calendar?from=${day(71)}&to=${day(71)}`, undefined, await staffToken());
  const hours = list.bookings.map((b: { start_time: string }) => Number(b.start_time.slice(0, 2)) + Number(b.start_time.slice(3)) / 60).sort((a: number, b: number) => a - b);
  expect(hours.length).toBe(results.filter((s) => s === 201).length);
  expect(hours.length).toBeGreaterThan(0);
  for (let i = 1; i < hours.length; i += 1) expect(hours[i] - hours[i - 1]).toBeGreaterThanOrEqual(3);
});
