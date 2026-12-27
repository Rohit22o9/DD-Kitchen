import type { Page } from '@playwright/test';
import { call, day, dialog, expect, newBooking, newCustomer, staffSignIn, staffToken, test, uniqueEmail, mail } from './helpers';

// Dates used here: 30 to 39 days ahead.
const open = (page: Page, ref: string) => page.goto(`/#admin/bookings?ref=${ref}`);

test('wrong password is refused, and signing out ends the session', async ({ page }) => {
  await page.goto('/#admin');
  await page.getByLabel('Email').fill('staff@example.test');
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await staffSignIn(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();
});

test('a request is approved and paid from the overview', async ({ page }) => {
  const p = await newCustomer('Oliver Grant', 'Grant Catering');
  const b = await newBooking(p, 30);
  await staffSignIn(page);
  await page.getByRole('link', { name: /Grant Catering/ }).first().click();
  await expect(dialog(page, b.reference_code)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await dialog(page, 'Approve this booking?').getByRole('button', { name: 'Approve' }).click();
  await expect(dialog(page, b.reference_code).getByText('Awaiting payment')).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Record payment' }).click();
  await dialog(page, 'Record payment').getByLabel('Payment reference').fill('GRANT');
  await dialog(page, 'Record payment').getByRole('button', { name: 'Record $917.20' }).click();
  await expect(dialog(page, b.reference_code).getByText('Confirmed')).toBeVisible();
  await expect(dialog(page).getByText('Door code')).toBeVisible();
  await mail(p.email, /confirmed/i);
});

test('declining needs a reason, which the customer is told', async ({ page }) => {
  const p = await newCustomer('Dee Clined');
  const b = await newBooking(p, 31);
  await staffSignIn(page);
  await open(page, b.reference_code);
  await dialog(page).getByRole('button', { name: 'Decline' }).click();
  const d = dialog(page, 'Decline this booking?');
  await d.getByRole('textbox').fill('The oven is being serviced that day.');
  await d.getByRole('button', { name: 'Decline booking' }).click();
  await expect(dialog(page, b.reference_code).getByText('The oven is being serviced that day.')).toBeVisible();
  await mail(p.email, /The oven is being serviced/);
  await newBooking(p, 31); // free again
});

test('staff book for someone without an account, move it, then cancel it', async ({ page }) => {
  const email = uniqueEmail('phone');
  await staffSignIn(page);
  await page.getByRole('button', { name: 'New booking' }).click();
  const d = dialog(page, /New booking/);
  await d.getByLabel('Date').fill(day(32));
  await d.getByLabel('Start (Perth)').selectOption('07:00');
  await d.getByLabel('Length').selectOption('4');
  await d.getByRole('button', { name: 'No account yet' }).click();
  await d.getByLabel('Full name').fill('Phil Phone');
  await d.getByLabel('Email').fill(email);
  await d.getByLabel('Phone').fill('0400 111 222');
  await expect(d.getByText(/Free, ends 11:00 AM/)).toBeVisible();
  for (const box of await d.getByRole('checkbox').all()) if (!(await box.isChecked())) await box.check();
  await d.locator('button[type=submit]').click();
  const panel = dialog(page, /DD-BK-/);
  await expect(panel.getByText('7:00 AM to 11:00 AM')).toBeVisible();
  await expect(panel.getByText('Booked by staff')).toBeVisible();

  await panel.getByRole('button', { name: 'Change', exact: true }).click();
  await dialog(page).getByLabel('Start (Perth)').selectOption('09:00');
  await dialog(page).getByLabel('Length').selectOption('5');
  await expect(dialog(page).getByText(/The price changes from/)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog(page, /^DD-BK-/).getByText('9:00 AM to 2:00 PM')).toBeVisible();

  await dialog(page).getByRole('button', { name: /^(Cancel booking|Decline)$/ }).click();
  await dialog(page).getByRole('textbox').fill('Customer called to cancel.');
  await dialog(page).locator('button[type=submit]').click();
  await expect(dialog(page, /^DD-BK-/).getByText('Customer called to cancel.')).toBeVisible();
});

test('closing a time blocks bookings, and a booked time cannot be closed', async ({ page }) => {
  const p = await newCustomer('Cleo Closed');
  const b = await newBooking(p, 34, '09:00');
  await staffSignIn(page);
  await page.goto('/#admin/availability');
  const form = page.locator('form').first();
  await form.getByLabel('Date').fill(day(34));
  await form.getByRole('button', { name: 'Close this time' }).click();
  await expect(form.getByRole('alert')).toContainText(b.reference_code);
  await form.getByLabel('Date').fill(day(33));
  await form.getByLabel('Reason').fill('Private family matter');
  await form.getByRole('button', { name: 'Close this time' }).click();
  await expect(page.getByText('Kitchen closed for that time.')).toBeVisible();
  await expect(newBooking(p, 33)).rejects.toThrow('409');
  // The reason is for staff only.
  expect(JSON.stringify(await call('GET', `/availability?date=${day(33)}`))).not.toContain('Private family matter');
  await page.getByRole('button', { name: 'Reopen' }).first().click();
  await dialog(page).getByRole('button', { name: 'Reopen' }).click();
  await expect(page.getByText('No closed times coming up')).toBeVisible();
  await newBooking(p, 33);
});

test('enquiries and storage requests are dealt with in the console', async ({ page }) => {
  const email = uniqueEmail('quinn');
  await call('POST', '/enquiries', { name: 'Quinn Query', email, phone: '+61 400 000 000', business_type: 'Kitchen hire', message: 'Do you have a dough sheeter?' });
  const p = await newCustomer('Fred Freezer');
  const s = await call('POST', '/storage-bookings', { phone: '+61 400 000 000', storage_type: 'freezer', start_date: day(300), end_date: day(307), duration_type: 'weekly', terms_accepted: true }, p.token);
  await staffSignIn(page);
  await page.goto('/#admin/enquiries');
  await page.getByRole('button', { name: 'Quinn Query' }).click();
  await dialog(page).getByLabel('Status').selectOption({ index: 1 });
  await dialog(page).getByLabel('Staff notes').fill('Called back, will visit Friday.');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Enquiry updated.')).toBeVisible();

  await page.goto(`/#admin/storage?ref=${s.reference_code}`);
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await expect(dialog(page, s.reference_code).getByText('Awaiting payment')).toBeVisible();
});

test('settings change what the public site and new bookings charge', async ({ page, context }) => {
  await staffSignIn(page);
  await page.goto('/#admin/settings');
  const before = await call('GET', '/config');
  const fee = page.getByLabel('Cleaning fee ($, ex GST)');
  try {
    await fee.fill('12.50');
    await page.getByRole('button', { name: 'Save rates and hours' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    const site = await context.newPage();
    await site.goto('/#pricing');
    await expect(site.getByText('$12.50').first()).toBeVisible();
  } finally {
    await call('PUT', '/admin/config', { cleaning_fee: before.cleaning_fee }, await staffToken());
  }
});
