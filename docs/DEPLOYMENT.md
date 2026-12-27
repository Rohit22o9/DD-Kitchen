# Running Daily Drop in production

## Go-live checklist

Business decisions and details

- [ ] Real ABN in `SELLER_ABN`, and the legal name in `SELLER_LEGAL_NAME`. The old Terms said "Daily Drop Ventures Pty Ltd"; the server default says "Daily Drop Commercial Kitchens Pty Ltd". Only one can be right on a tax invoice.
- [ ] Bank details in `PAYMENT_*`, checked against the actual account.
- [ ] Prices, shortest booking, opening hours and bond under **Prices and details**.
- [ ] Terms and privacy notice reviewed by a lawyer. See "Privacy" below.
- [ ] Accountant has looked at a sample tax invoice, an adjustment note and a bond settlement.

Services

- [ ] MongoDB Atlas cluster in an Australian region, with its own database user and network access limited to the API host.
- [ ] Atlas backups on, and one restore rehearsed. See "Backups".
- [ ] SMTP provider set up with SPF, DKIM and DMARC for the sending domain. Then set `REQUIRE_EMAIL_VERIFICATION=true`.
- [ ] `ADMIN_NOTIFY_EMAIL` and `ALERT_WEBHOOK_URL` set, or a decision not to use them.
- [ ] Uptime monitor on `https://<api>/api/health`. It answers 503 when the database is unreachable.

Security

- [ ] New random `JWT_SECRET` and `ENCRYPTION_KEY` (32+ characters), stored only in the host's secret settings and in a password manager. Losing `ENCRYPTION_KEY` means every staff member sets up two-factor again.
- [ ] `REQUIRE_ADMIN_2FA=true` (already in `render.yaml`).
- [ ] At least two super admin accounts, one per person, created with `npm run create-admin`.
- [ ] Old Google Apps Script deployment archived, and any Gemini key from the old frontend revoked. Both were public in the old code.
- [ ] Keypad code changed if `4892#` was ever real.
- [ ] HTTPS on both addresses. Render does this. The API refuses to start in production unless `APP_URL` starts with `https://`.
- [ ] CI is green on the commit being released.

After release

- [ ] **System** page (super admin) shows no unexpected warnings.
- [ ] One full run on the live site: sign up, request a booking, approve it, record payment, see the door code, cancel it, refund it.
- [ ] Response headers checked, for example with securityheaders.com.

## Deploying

`render.yaml` describes both services: *New > Blueprint* on Render and fill in the values it asks for. Any Node 20+ host works
for the API (there is a `Dockerfile`) and any static host for `frontend/dist`. On another static host, copy the
headers from `render.yaml`. GitHub Pages cannot send them, so prefer a host that can.

Deploy the API first, then the website. The website never needs a newer API than the one it was built with.

## Database changes

- The API creates missing indexes when it starts. New fields are optional, so documents written by the previous version stay valid.
- Coming from v1 only: `DRY_RUN=true npm run migrate:v2`, read the report, take a backup, then run it without `DRY_RUN`.
- Coming from a v2 release before December 2026: `npm run scrub:outbox` counts delivered emails still stored in full, and `APPLY=true npm run scrub:outbox` removes their content. This cannot be undone.
- Test any script on a restored copy of the database first. Never point tests at a real database.

## Backups

- Atlas M10 and above: turn on Cloud Backup with point-in-time restore. Smaller tiers: schedule `mongodump` to encrypted storage in Australia.
- Uploaded certificates and insurance documents are in the same database, so the same backup covers them.
- Rehearse: restore to a new cluster, point a staging API at it, open **System** and **Invoices and bonds**, and compare totals.
- Agree how much data you can afford to lose. Daily dumps can lose a day of bookings and payments.

## Rolling back

1. Redeploy the previous release of the website, then of the API (Render: *Deploys > Rollback*). Its own dependencies must be installed with it (`npm ci`): the old code does not run on the newer database library.
2. The previous version can read data written by this one, because fields were only added. This was tested in both directions on a local database. It ignores permissions and the audit log, so limited staff accounts would have full staff access until you roll forward: disable them first if that matters.
3. Restore the database only for damaged data. It also discards every booking made since the backup, so export those first with **Reports > Export bookings**.

## Watching it

- Logs go to standard output, one line per event, with a request id that also appears in error messages. Secrets and email addresses are masked.
- `ALERT_WEBHOOK_URL` receives crashes and emails that stopped retrying. For full error tracking, connect a service such as Sentry in `backend/src/middlewares/errorHandler.js`. None is included.
- The **System** page shows the database, email queue and missing settings.

## Privacy

What the system does: collects only what a booking needs, lets customers download their data, shows staff only the areas
they need, records staff changes, masks addresses in logs, removes sent email content, and keeps documents private.

What it does not do, and a person must decide:

- Whether the Privacy Act 1988 and the Australian Privacy Principles apply to the business, and whether the privacy notice meets them.
- How long to keep accounts, documents and invoices. Nothing is deleted automatically except ended sessions and the queue entries for sent emails. Tax records generally have to be kept for years, so there is no "delete my account" button; requests are handled by hand.
- Where data is held. SMTP, Google Sheets and Gemini providers may be outside Australia.
- A data breach response plan.

This is a description of the software, not legal advice.
