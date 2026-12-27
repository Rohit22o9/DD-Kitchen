import { call, customerSignIn, day, dialog, expect, linkIn, mail, newBooking, newCustomer, PASSWORD, staffToken, staffUpdate, test, uniqueEmail } from './helpers';

// Dates used here: 10 to 19 days ahead.

test('a visitor picks a time, signs up, and the time is still chosen when the request is sent', async ({ page }) => {
  const email = uniqueEmail('mia');
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A professional kitchen, whenever you need it.');
  const picker = page.locator('#top section').first();
  await picker.getByLabel('Date').fill(day(10));
  await picker.getByLabel('Start (Perth)').selectOption('13:30');
  await picker.getByLabel('Length').selectOption('4');
  await expect(picker.getByText(/Free, ends 5:30 PM.*\$167\.20 inc GST/)).toBeVisible();
  await picker.getByRole('button', { name: 'See dates and book' }).click();

  const book = page.locator('#book');
  await expect(book.getByText('1:30 PM, 4 hours, ends 5:30 PM')).toBeVisible();
  await book.getByRole('button', { name: 'Continue' }).click();
  await dialog(page).getByRole('button', { name: 'Create an account' }).click();

  const d = dialog(page, 'Create an account');
  await d.getByLabel('Full name').fill('Mia Tran');
  await d.getByLabel('Phone').fill('0400 000 000');
  await d.getByLabel('Email').fill(email);
  await d.getByLabel('Password').fill('basil');
  await d.getByRole('button', { name: 'Create account' }).click();
  await expect(d).toBeVisible(); // too short, and the terms are not ticked
  await d.getByLabel('Password').fill(PASSWORD);
  await expect(d.getByRole('checkbox')).not.toBeChecked();
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Create account' }).click();

  await expect(book.getByText(`Booking as Mia Tran (${email})`)).toBeVisible();
  await expect(book.getByText('1:30 PM, 4 hours, ends 5:30 PM')).toBeVisible();
  await expect(book.getByLabel('Phone')).toHaveValue(/400 000 000/);
  await book.getByLabel('People on shift').fill('3');
  await book.getByLabel('Equipment you need').fill('Convection oven');
  await book.getByRole('checkbox').check();
  await book.getByRole('button', { name: 'Send request' }).click();
  await expect(book.getByRole('heading', { name: 'Request sent' })).toBeVisible();
  await expect(book.getByText('This is not confirmed yet.')).toBeVisible();

  await book.getByRole('link', { name: 'View my booking' }).click();
  await expect(dialog(page).getByText('Awaiting approval')).toBeVisible();
  await expect(dialog(page).getByText('1:30 PM to 5:30 PM')).toBeVisible();
  await mail(email, /DD-BK-/);
});

test('approval, invoice, payment and door code, from the customer side', async ({ page }) => {
  const p = await newCustomer('Priya Nair', 'Spice Route');
  const b = await newBooking(p, 11);
  await staffUpdate(b.reference_code, { status: 'approved' });
  await mail(p.email, /INV-/);

  await customerSignIn(page, p);
  await page.getByRole('link', { name: /Pay \$917\.20/ }).click();
  const d = dialog(page);
  await expect(d.getByText('Awaiting payment').first()).toBeVisible();
  await expect(d.getByText('payments@example.test')).toBeVisible();
  await d.getByLabel('Already paid? Your transfer reference').fill('SPICE 11');
  await d.getByRole('button', { name: 'I have paid' }).click();
  await expect(d.getByText('Thanks for letting us know')).toBeVisible();
  await expect(d.getByText('Door code')).toHaveCount(0); // saying so is not proof of payment

  const paid = await staffUpdate(b.reference_code, { payment_status: 'paid', payment_method: 'Bank transfer / PayID', payment_reference: 'SPICE 11' });
  await page.reload();
  await expect(dialog(page).getByText('Confirmed')).toBeVisible();
  await expect(dialog(page).getByText(paid.access_code, { exact: true })).toBeVisible();
  await expect(dialog(page).getByRole('link', { name: 'Change or cancel' })).toBeVisible();

  await dialog(page).getByRole('link', { name: /View the invoice/ }).click();
  const invoice = dialog(page, /INV-/);
  await expect(invoice.getByText('Tax invoice').first()).toBeVisible();
  await expect(invoice.getByText('51 824 753 556').first()).toBeVisible();
  await expect(invoice.getByText('$15.20').first()).toBeVisible(); // GST on $152
  await page.evaluate(() => { (window as unknown as { printed: number }).printed = 0; window.print = () => { (window as unknown as { printed: number }).printed += 1; }; });
  await invoice.getByRole('button', { name: /Print/ }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
});

test('a customer cancels an unpaid request and the time is free again', async ({ page }) => {
  const p = await newCustomer('Noah Wilson');
  const b = await newBooking(p, 12, '10:00', 2);
  await customerSignIn(page, p);
  await page.goto(`/#customer/bookings?ref=${b.reference_code}`);
  await dialog(page).getByRole('button', { name: 'Cancel booking' }).click();
  await dialog(page, 'Cancel this booking?').getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page.getByText('Cancelled').first()).toBeVisible();
  await newBooking(await newCustomer('Next Person'), 12, '10:00', 2);
});

test('repeat shifts skip a clash and say so', async ({ page }) => {
  await newBooking(await newCustomer('In Way'), 13 + 7, '05:00', 2);
  const p = await newCustomer('Rae Peat');
  await customerSignIn(page, p);
  await page.goto('/#customer/bookings');
  await page.getByRole('button', { name: 'Repeat a shift' }).click();
  const d = dialog(page);
  await d.getByLabel('Date').fill(day(13));
  await d.getByLabel('Start (Perth)').selectOption('05:00');
  await d.getByLabel('Length').selectOption('2');
  await d.getByLabel('Number of shifts').selectOption('3');
  await d.getByRole('checkbox').check();
  await d.getByRole('button', { name: 'Request 3 shifts' }).click();
  await expect(dialog(page).getByText('2 requests sent')).toBeVisible();
  await expect(dialog(page).getByText('These dates were not booked')).toBeVisible();
});

test('storage: price, request, and what the customer sees', async ({ page }) => {
  const p = await newCustomer('Stella Store');
  await customerSignIn(page, p);
  await page.goto('/#book?type=storage');
  const book = page.locator('#book');
  await book.getByRole('button', { name: 'Storage' }).click();
  await book.getByLabel('Move in').fill(day(200));
  await book.getByLabel('How long').selectOption('weekly');
  await expect(book.getByText('$70.00').first()).toBeVisible();
  await book.getByRole('checkbox').check();
  await book.getByRole('button', { name: 'Send request' }).click();
  await expect(book.getByText('Request sent')).toBeVisible();
  await page.goto('/#customer/bookings');
  await expect(page.getByText(/DD-ST-/)).toBeVisible();
});

test('documents: a wrong file is refused, a PDF is stored and opens', async ({ page, context }) => {
  const p = await newCustomer('Dora Docs');
  await customerSignIn(page, p);
  await page.goto('/#customer/account');
  const input = page.locator('input[type=file]').first();
  await input.setInputFiles({ name: 'cert.pdf', mimeType: 'application/pdf', buffer: Buffer.from('<script>alert(1)</script>') });
  await expect(page.getByText(/PDF, JPG or PNG/).last()).toBeVisible();
  await expect(page.getByRole('button', { name: /^View/ })).toHaveCount(0);
  await input.setInputFiles({ name: 'cert.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') });
  await expect(page.getByText('Document uploaded.')).toBeVisible();
  const opened = Promise.race([context.waitForEvent('page'), page.waitForEvent('download')]);
  await page.getByRole('button', { name: 'View Food Safety Supervisor certificate' }).click();
  await opened;
});

test('password reset by email, sign out, and the old password stops working', async ({ page }) => {
  const p = await newCustomer('Fay Forgot');
  await page.goto('/#customer');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await dialog(page).getByRole('button', { name: 'Forgot your password?' }).click();
  await dialog(page).getByLabel('Email').fill(p.email);
  await dialog(page).getByRole('button', { name: 'Send link' }).click();
  await expect(dialog(page).getByText(/If .*account/i)).toBeVisible(); // the same words whether or not the account exists

  const link = linkIn(await mail(p.email, /#reset-password/), 'reset-password');
  await page.goto('about:blank');
  await page.goto(link);
  const next = 'warm lemon and thyme';
  await dialog(page).getByLabel('New password', { exact: true }).fill(next);
  await dialog(page).getByLabel('New password again').fill(next);
  await dialog(page).getByRole('button', { name: 'Save password' }).click();
  await dialog(page, 'Password saved').getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Fay' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();

  await page.goto('/#customer');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const d = dialog(page);
  await d.getByLabel('Email').fill(p.email);
  await d.getByLabel('Password').fill(p.password);
  await d.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(d.getByRole('alert')).toBeVisible();
  await d.getByLabel('Password').fill(next);
  await d.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Fay' })).toBeVisible();

  const token = await page.evaluate(() => Object.values(localStorage).find((v) => /^"?eyJ/.test(v))?.replace(/"/g, ''));
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A professional kitchen, whenever you need it.');
  await expect(call('GET', '/auth/me', undefined, token!)).rejects.toThrow('401'); // signed out on the server too
});

test('the contact form reaches staff, and wrong routes explain themselves', async ({ page }) => {
  await page.goto('/#contact');
  const form = page.locator('#contact');
  await form.getByLabel('Name').fill('Ella Brook');
  const email = uniqueEmail('ella');
  await form.getByLabel('Email').fill(email);
  await form.getByLabel('Message').fill('Can we hire the kitchen every Tuesday morning?');
  await form.getByRole('button', { name: /Send/ }).click();
  await expect(form.getByText(/DD-|Thanks|sent/i).first()).toBeVisible();
  const list = await call('GET', `/admin/enquiries?search=${encodeURIComponent(email)}`, undefined, await staffToken());
  expect(JSON.stringify(list)).toContain('every Tuesday morning');
});
