# Quality report, 27 December 2026

Compares branch `hardening/production-readiness` with the starting point, tag `pre-hardening-backup`.
Everything below was checked on a local machine with throwaway databases. No live database, email account or bank was used.

## Test results

| Check | Before | After |
|---|---|---|
| API tests, real MongoDB replica set | 68 of 68 | 105 of 105 |
| Unit and component tests | none | 19 of 19 |
| Browser tests on the production build (Chrome) | none (a smoke test that needed manual setup) | 27 of 27 |
| Known vulnerable packages | API: 6, of which 4 critical | API: 0. Website: 0 |
| Images shipped | about 11 MB | about 1 MB |

The browser tests cover sign-up, sign-in, password reset by email, booking, approval, payment, door code, invoice, cancelling,
repeat shifts, storage, document upload, enquiries, closed times, price changes, staff accounts and permissions, refunds, bonds,
two-factor, and sign-out. Every screen is opened at phone and desktop size for accessibility (axe, no violations) and at phone, tablet and desktop size for content that is cut off.

Also checked by hand: production mode (refuses to start without an ABN or an https address, forces two-factor before any finance
data, blocks the 11th wrong password), and the upgrade and rollback path using the old release's own code on the same data.

**Simultaneous bookings.** Each half hour is one database record with a unique index, claimed in a transaction. Tested with two people
pressing Send at the same moment in two browsers, 25 overlapping requests at once, and staff moves racing closed times. No overlap occurred.

## Issues found and fixed

Security

| Issue | Fix |
|---|---|
| Critical advisories in the MongoDB driver | Upgraded |
| Login limit could be reset by adding spaces or capitals to the email | Counter uses the cleaned email, plus a limit per account from any address |
| Required two-factor could be skipped through the customer booking route | Same check on every route that grants staff rights |
| Sent emails, including live reset links, kept forever | Content removed after sending; script for old records |
| Signing out left the token working | Tokens are cancelled on the server |
| Staff had all-or-nothing access | Eight permissions, enforced by the API and tested route by route |
| No record of staff actions | Audit log with who, what, when, before and after |
| Staff-written closure reasons shown publicly | Public sees only "Closed" |
| CSV exports could carry spreadsheet formulas | Escaped |
| Logs could hold addresses and secrets | Masked |
| No content security policy on the website | Strict policy: own scripts only |

Bugs and misleading screens

- Dashboards, reports, notifications and the customer page showed invented bookings, revenue, a Visa card and an insurance policy. All figures are now real, and an empty system looks empty.
- "New booking" opened an existing booking. The handbook download and the "transfer sent" button did nothing.
- The homepage quoted less than customers were charged (6 hours: $204 against $228). It now shows the server's price.
- Staff could mark a booking refunded without the invoice changing.
- The chosen time was lost after signing in, the terms box was ticked in advance, and only 10 start times were offered.
- Two serious bugs in my own new code were caught by the browser tests and fixed: approving a booking crashed the console, and the security policy blocked a font.

## Workflow changes

**Staff.** One console. The overview lists what needs someone: requests, payments to check, refunds, bonds, enquiries, with today and tomorrow beside it.
A booking opens in one panel to approve, decline with a reason, change, cancel, take payment or complete. New: booking on a customer's behalf,
moving a booking with a live clash check, calendar, closed times, enquiries, customers with documents, reports with export.

**Super admin.** The same console with more in it: invoices, refunds, bonds, bank statement import, staff accounts with permissions
and emailed password links, audit log, and a system page that says what is not set up. The last super admin cannot be removed.

**Customers.** Overview with what to do next, pay details, printable tax invoices, repeat shifts, documents, two-factor, data download.

## Design

One light system across every screen: white cards, forest green actions, orange for the brand, one typeface, no gradients. Tables become
cards on phones. Stock photos were replaced by your own photos of the kitchen and equipment. Original photos and logos moved to `design-assets/`.

## Removed, and why

- The old components (replaced), duplicate logo files, stock photos and unused icons. All are in the backup tag.
- Certification badges (NSF, WaterMark, AGA and others) and "HACCP certified": nothing in the project supports the claims.
- Public links to the admin pages. There is one "Staff sign in" link in the footer.

## Still open

Needs a decision from the business

1. ABN and legal name. The old Terms name "Daily Drop Ventures Pty Ltd", the server "Daily Drop Commercial Kitchens Pty Ltd".
2. Shortest booking: the old site said 4 hours, the server allows 2. The site now follows the server.
3. The Terms describe a 48-hour cancellation rule with a 20% fee. Staff apply it by hand; the system does not.
4. The FAQ says other hirers may be present, but the system books the whole kitchen to one customer.
5. Insurance: $10M in the Terms, $20M on the old site.
6. The main homepage photo has staff added by AI. The other photos are unedited.
7. The Terms and the new privacy notice need a lawyer. No legal compliance is claimed.

Needs an outside service (written, not tested against the real thing)

- MongoDB Atlas, SMTP email, Google Sheets, Gemini and alert webhook all need your accounts. Without email the console tells staff to contact customers themselves.
- Payments are bank transfer or PayID, recorded by staff. There is no card payment.
- Door codes are generated but the keypad is not connected. Staff set the code on the door.

Not done

- No real deployment, load test, backup restore or outside penetration test. Browser tests ran in Chrome only, not Safari or Firefox.
- The new CI jobs have not run on GitHub yet.
- Error tracking is a webhook, not a full service such as Sentry.
- `backend/src/scripts/migrateV2.js` contains a personal email address from an old seed account.
- The linter reports style warnings (state set inside effects), no errors.

## Assessment

| Area | Before | After | Why not higher |
|---|---|---|---|
| Security | 6 | 9 | No outside penetration test |
| Data integrity | 8 | 9.5 | |
| Staff and super admin workflows | 4 | 9 | Not yet used by real staff |
| Customer experience | 5 | 9 | |
| Design and accessibility | 5 | 9 | Chrome only, no screen reader user has tried it |
| Tests | 6 | 9 | |
| Production readiness | 5 | 8 | Not deployed; the items above are open |

Overall about 6 before and **9 for the software itself**. These scores are my own judgement from the evidence above. It should not be called
production-ready until the go-live checklist in [DEPLOYMENT.md](DEPLOYMENT.md) is done.
