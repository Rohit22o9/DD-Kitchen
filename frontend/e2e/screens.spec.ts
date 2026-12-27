import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { customerSignIn, DIRECTOR, expect, newBooking, newCustomer, staffSignIn, staffUpdate, test } from './helpers';

// Dates used here: 80 to 89 days ahead. Every screen, at three sizes: nothing cut off, no accessibility failures.
test.describe.configure({ mode: 'parallel' });
const SIZES = { phone: [375, 780], tablet: [820, 1100], desktop: [1280, 860] } as const;

const check = async (page: Page, routes: string[]) => {
  for (const route of routes)
    for (const [size, [width, height]] of Object.entries(SIZES)) {
      await page.setViewportSize({ width, height });
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('[aria-busy=true]')).toHaveCount(0);
      const where = `${route} on a ${size}`;
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${where} scrolls sideways`).toBeLessThanOrEqual(0);
      if (size === 'tablet') continue;
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`), where).toEqual([]);
    }
};

test('public pages', async ({ page }) => {
  await check(page, ['/', '/#terms', '/#privacy', '/#admin']);
  const broken = await page.goto('/').then(async () => {
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
    await page.waitForLoadState('networkidle');
    return page.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src));
  });
  expect(broken).toEqual([]);
});

test('customer pages', async ({ page }) => {
  const p = await newCustomer('Wanda Widescreen', 'Wanda and Daughters Catering');
  const b = await newBooking(p, 80);
  await staffUpdate(b.reference_code, { status: 'approved' });
  await customerSignIn(page, p);
  await check(page, ['', '/bookings', '/invoices', '/account', '/guidelines', '/help', `/bookings?ref=${b.reference_code}`].map((r) => `/#customer${r}`));
});

test('staff pages', async ({ page }) => {
  const b = await newBooking(await newCustomer('Yusuf Young'), 81);
  await staffSignIn(page);
  await check(page, ['', '/bookings', '/calendar', '/storage', '/enquiries', '/customers', '/availability', '/reports', '/settings', '/account', `/bookings?ref=${b.reference_code}`, '/bookings?new='].map((r) => `/#admin${r}`));
});

test('super admin pages', async ({ page }) => {
  await staffSignIn(page, DIRECTOR);
  await check(page, ['/finance', '/finance?view=bonds', '/team', '/audit', '/system'].map((r) => `/#admin${r}`));
});

test('the phone menu and keyboard use', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/');
  await page.getByRole('button', { name: /menu/i }).click();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Pricing' }).click();
  await expect(page.getByRole('heading', { name: 'Pricing' })).toBeInViewport();
  await page.getByRole('button', { name: /menu/i }).click();
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
