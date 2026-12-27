import { call, day, dialog, DIRECTOR, expect, linkIn, mail, newBooking, newCustomer, STAFF, staffSignIn, staffToken, staffUpdate, test, totp, uniqueEmail } from './helpers';

// Dates used here: 50 to 59 days ahead.

test('adding staff: emailed link, own password, only the chosen areas, then disabled', async ({ page, browser }) => {
  const email = uniqueEmail('casual');
  await staffSignIn(page, DIRECTOR);
  await page.goto('/#admin/team');
  await page.getByRole('button', { name: 'Add staff' }).click();
  const d = dialog(page, 'Add staff');
  await d.getByLabel('Full name').fill('Cass Casual');
  await d.getByLabel('Work email').fill(email);
  for (const box of await d.getByRole('checkbox').all()) await box.uncheck();
  await d.getByRole('checkbox', { name: /^Bookings/ }).check();
  await d.getByRole('button', { name: 'Create account' }).click();
  await expect(dialog(page, 'Password link').getByText(`emailed to ${email}`)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Done' }).click();

  const context = await browser.newContext();
  const theirs = await context.newPage();
  const password = 'seven orange bicycles';
  await theirs.goto(linkIn(await mail(email, /#reset-password/), 'reset-password'));
  await dialog(theirs).getByLabel('New password', { exact: true }).fill(password);
  await dialog(theirs).getByLabel('New password again').fill(password);
  await dialog(theirs).getByRole('button', { name: 'Save password' }).click();
  await expect(dialog(theirs, 'Password saved')).toBeVisible();
  await theirs.goto('about:blank');
  await staffSignIn(theirs, { name: 'Cass Casual', email, password });
  const nav = theirs.getByRole('navigation', { name: 'Staff console' });
  await expect(nav.getByRole('link', { name: 'Bookings' })).toBeVisible();
  for (const hidden of ['Customers', 'Prices and details', 'Reports', 'Invoices and bonds', 'Staff accounts', 'Audit log']) await expect(nav.getByRole('link', { name: hidden })).toHaveCount(0);
  for (const path of ['settings', 'customers', 'finance', 'team', 'audit', 'system']) {
    await theirs.goto(`/#admin/${path}`);
    await expect(theirs.getByText("You can't open this page")).toBeVisible();
  }
  // Hiding a link is not security: the server refuses too.
  const token = (await call('POST', '/admin/login', { username: email, password })).access_token;
  for (const path of ['/admin/users', '/invoices', '/superadmin/staff', '/superadmin/audit-logs']) await expect(call('GET', path, undefined, token)).rejects.toThrow('403');

  await page.getByRole('button', { name: 'Cass Casual' }).click();
  await dialog(page).getByRole('button', { name: /^Disable/ }).click();
  await dialog(page, 'Disable this account?').getByRole('button', { name: 'Disable account' }).click();
  await expect(page.getByText('Disabled').first()).toBeVisible();
  await theirs.goto('/#admin/bookings');
  await theirs.reload();
  await expect(theirs.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();
  await context.close();
});

test('refund and bond: money figures, customer copy and audit trail', async ({ page }) => {
  const p = await newCustomer('Rita Refund', 'Refund Foods');
  const b = await newBooking(p, 50);
  await staffUpdate(b.reference_code, { status: 'approved' });
  await staffUpdate(b.reference_code, { payment_status: 'paid', payment_method: 'Cash' });
  await staffSignIn(page, DIRECTOR);
  await page.goto(`/#admin/finance?ref=${b.reference_code}`);
  const panel = dialog(page, /INV-/); // opens by itself when there is one match
  await panel.getByRole('button', { name: 'Refund' }).click();
  await dialog(page, 'Record a refund').getByLabel('Amount (inc GST)').fill('9999');
  await dialog(page, 'Record a refund').getByLabel('Reason').fill('Oven fault');
  await dialog(page, 'Record a refund').getByRole('button', { name: 'Record refund' }).click();
  await expect(dialog(page, 'Record a refund')).toBeVisible(); // more than was paid
  await dialog(page, 'Record a refund').getByLabel('Amount (inc GST)').fill('55');
  await dialog(page, 'Record a refund').getByRole('button', { name: 'Record refund' }).click();
  await expect(dialog(page, /INV-/).getByText(/\$55\.00/).first()).toBeVisible();

  await dialog(page, /INV-/).getByRole('button', { name: 'Settle bond' }).click();
  await dialog(page, 'Settle the bond').getByLabel('Amount to keep').fill('100');
  await dialog(page, 'Settle the bond').getByLabel('Reason for keeping it').fill('Extra cleaning');
  await dialog(page, 'Settle the bond').getByRole('button', { name: 'Settle bond' }).click();
  await expect(dialog(page, /INV-/).getByText(/Extra cleaning/).first()).toBeVisible();

  const invoices = await call('GET', '/auth/invoices', undefined, p.token);
  expect(JSON.stringify(invoices)).toContain('Extra cleaning');

  await page.goto('/#admin/audit');
  await expect(page.getByText(/refund/i).first()).toBeVisible();
  await expect(page.getByText(/bond/i).first()).toBeVisible();
});

test('a custom invoice adds up, and a plain staff account cannot open the finance pages', async ({ page }) => {
  await staffSignIn(page, DIRECTOR);
  await page.goto('/#admin/finance');
  await page.getByRole('button', { name: 'Other invoice' }).click();
  const d = dialog(page, 'Other invoice');
  await d.getByLabel('Customer name').fill('Market Stall Co');
  await d.getByLabel('Description').fill('Equipment hire');
  await d.getByLabel('Quantity').fill('3');
  await d.getByLabel('Price ex GST').fill('19.99');
  await d.locator('button[type=submit]').click();
  await expect(dialog(page, /INV-/).getByText('$65.97').first()).toBeVisible(); // 59.97 + 6.00 GST
  await page.goto('/#admin/system');
  await expect(page.getByText('Connected')).toBeVisible();
  await expect(call('GET', '/invoices', undefined, await staffToken(STAFF))).rejects.toThrow('403');
});

test('two-factor sign-in: set up, needed at the next sign-in, and a used code is refused', async ({ page }) => {
  // A fresh super admin, so the shared accounts stay as they are.
  const email = uniqueEmail('twofa');
  const boss = await staffToken(DIRECTOR);
  await call('POST', '/superadmin/staff', { full_name: 'Tess Twofa', email, role: 'super_admin' }, boss);
  const token = new URL(linkIn(await mail(email, /#reset-password/), 'reset-password').replace('#', '')).searchParams.get('token');
  const password = 'eleven silver teapots';
  await call('POST', '/auth/reset-password', { token, new_password: password });
  const who = { name: 'Tess Twofa', email, password };
  await staffSignIn(page, who);
  await page.goto('/#admin/account');
  await page.getByRole('button', { name: 'Set up' }).click();
  const d = dialog(page, 'Two-factor sign-in');
  await expect.poll(() => d.getByRole('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0); // the policy allows the QR code
  const secret = (await d.locator('.font-mono').innerText()).trim();
  await d.getByLabel('6-digit code').fill('000000');
  await d.getByRole('button', { name: 'Turn on' }).click();
  await expect(d.getByRole('alert')).toBeVisible();
  const code = totp(secret);
  await d.getByLabel('6-digit code').fill(code);
  await d.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('On', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const field = page.getByLabel('Code from your authenticator app');
  await field.fill(code);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible(); // already used
  await field.fill(totp(secret, 1));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Tess' })).toBeVisible();
});

test('a busy week shows up in the calendar and reports', async ({ page }) => {
  const p = await newCustomer('Cal Ender', 'Calendar Cakes');
  const b = await newBooking(p, 6, '22:00', 4);
  await staffUpdate(b.reference_code, { status: 'approved' });
  await staffUpdate(b.reference_code, { payment_status: 'paid', payment_method: 'Cash' });
  await staffSignIn(page, DIRECTOR);
  await page.goto('/#admin/calendar');
  await page.getByRole('button', { name: /Calendar Cakes/ }).first().click(); // 10 PM to 2 AM, on day 6 of the week shown
  await expect(dialog(page, b.reference_code).getByText(/next day/)).toBeVisible();
  await page.goto('/#admin/reports');
  await expect(page.getByText('Income received', { exact: true })).toBeVisible();
  const report = await call('GET', `/admin/reports?from=${day(0)}&to=${day(0)}`, undefined, await staffToken(DIRECTOR));
  expect(JSON.stringify(report)).toMatch(/"income"/);
});
