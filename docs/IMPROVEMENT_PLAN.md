# Improvement plan

Written after the audit on 27 December 2026, before implementation. Outcomes are in
[QUALITY_REPORT.md](QUALITY_REPORT.md).

Starting point: branch `main` at `8417092` (tag `pre-hardening-backup`). 68/68 backend tests passed, the frontend
built, and `npm audit` reported 4 critical backend advisories.

## P0: wrong, unsafe or misleading

| # | Problem | Evidence |
|---|---|---|
| 1 | Staff dashboard, notifications and Reports show invented data | Empty database still shows 3 bookings, $167.20 revenue, $400 bonds, "Rohit", "74.2% utilisation" |
| 2 | Customer dashboard shows invented data | "8 completed", "$616.00 paid", "Visa ending in 4242", a "Verified" insurance policy nobody lodged |
| 3 | Fake actions | "+ New booking" opens an existing booking; the handbook "download" is an alert |
| 4 | Homepage calculator quotes less than the server charges | 6 h: $204 quoted, $228 charged. 10 h: $310 / $380. 24 h: $696 / $912 |
| 5 | Critical advisories in the MongoDB driver | `npm audit --omit=dev` |
| 6 | Login limiter can be sidestepped | The key uses the raw email, so `" a@b.c"` and `"a@b.c"` count separately |
| 7 | `REQUIRE_ADMIN_2FA` can be sidestepped | `GET /bookings/:ref` gives staff rights without the 2FA check |
| 8 | No audit trail | One log line for document downloads |
| 9 | Staff can mark a booking "refunded" with no adjustment note | Books and bookings disagree |
| 10 | Sent emails, including live reset links, stay in the database forever | `outboxjobs` |

## P1: missing workflows

1. Staff: create a booking for a customer, reschedule or edit it, cancel with a reason, see refunds due.
2. Staff: action enquiries (the API existed, the screen did not).
3. Superadmin: manage staff accounts and permissions, see the audit log and system health.
4. Customers: view and print tax invoices, cancel storage, sign in with a two-factor code, keep the chosen slot after signing in.
5. Lists that stop silently at 200 to 1,000 rows need paging.

## P2: experience

One light design system for all portals; one staff console with navigation by permission; phone layouts; keyboard and
screen-reader support; loading, empty, error and success states; images in WebP with duplicates removed.

## P3: production

Dependency upgrades, structured logs, alerting hook, CSP, deployment, backup and rollback runbook, CI coverage.

## Ground rules

- Existing data stays valid: new fields are optional and new indexes are additive. No destructive migration.
- The API stays backwards compatible where the old client used it.
- Tests only run against an in-memory or explicitly local database.
