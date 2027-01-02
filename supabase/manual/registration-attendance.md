# Registration attendance · 06B.6

## Installation

Review existing global and assigned attendance grants before exposing the routes. Keep migrations 001–015 in place. With the same migration owner and existing pgcrypto in extensions, apply only **supabase/migrations/016_registration_attendance.sql** once. Adding an occupant UUID to existing memberships requires a table lock. Schedule a quiet window. No decisions, passes or visits are created by installation.

Run these read-only catalogue checks in order. They do not prove runtime authorization.

1. supabase/manual/verification.sql
2. supabase/manual/verify_registration_attendance.sql

For broader regression coverage also use supabase/manual/verify_registration_foundation.sql, supabase/manual/verify_registration_sync.sql, supabase/manual/verify_registration_records.sql, supabase/manual/verify_registration_decisions.sql and supabase/manual/verify_registration_notifications_exports.sql.

Use Node 24. The developer installs the QR SVG renderer, browser decoder and its peer and updates the npm lockfile together. No new environment settings, service keys, OAuth grants or workers.

```
npm install qrcode.react@4 @zxing/browser@0.1.5 @zxing/library@0.21.3
npm run typecheck
npm run lint
node --test tests/registration-attendance.test.mjs
npm run build
npm run dev
```

## Access and recovery

Open /manage/dashboard/registrations/[id]/attendance or its /scan child. The event UUID selects the scope. Attendance alone supports scanning, aggregate counts and minimal two-character manual lookup. Adding view_records unlocks browsing and history. Add export_records as well for CSV. Only the Owner can issue, rotate, revoke, inspect physical identity for an exception or reverse a current visit. Review captured reason codes in history. Never enter identity documents or contacts into audit fields.

An allocated, approved registration needs current decision checks and cleared duplicates. Paid attendance needs verified payment even at the venue. A confirmed member needs a bound account matching the verified Google identity. Unlinked pending named people may enter only after physical inspection and Owner confirmation, without identity or pass changes. Imported identity acknowledgement is insufficient. Each pass is unique to one event, registration, membership and occupant. Issuance returns a random 256-bit code once in a private POST response. Only its SHA-256 digest persists. Treat both as confidential. Exclude request and response bodies from tracing, analytics and proxy logs. Never share screenshots. Close the dialog after presentation. Lost codes require rotation. Expiry is the earlier of event end and 24 hours after issuance. Bookkeeping and department-only edits preserve credentials unless reconsideration changes eligibility. Other registration changes, membership security changes and relevant event or policy updates conservatively retire affected credentials. Reapproval never unrevokes a retired code. The future participant dashboard should recheck the authenticated account against the exact member and rotate on demand through a separate scoped RPC. No code authenticates a user.

For pending identities, missing and null contacts are equivalent. A single contact correction keeps the occupant. A changed normalized name, simultaneous replacement of both known contacts, or a recognizable teammate swap starts a new occupant. Slot changes retain prior visits in history without transferring them. Identical unverified people cannot be distinguished from the payload alone. For a known replacement with indistinguishable details, remove and save the member before adding the replacement. A material correction can still require fresh approval under 014.

Counts cover current nonremoved, nonanonymized people. Attendance percentage includes inspected exceptions in the numerator and all reported people in the denominator. Remaining counts only eligible absent people. History retains reversed visits and prior occupants without attributing them to replacements. CSV covers current occupants for the whole event, including an indicator of prior reversals. Restrict exports to 2,000 participants and 4 MB of projected JSON. Confirm again after any snapshot change.

## Disposable integration only

Never run **supabase/manual/test_registration_attendance.sql** on production or shared staging. Use an empty local database through 016 with a disposable, already authenticated Google test Owner and valid Supabase session. The fixture checks this identity through existing helpers and never inserts Auth identities. No actual participant data. Set the session option `set udvab.test_environment = 'disposable';` immediately before running the file on the same connection. It creates synthetic registrations, uses the verified test account for one association and rolls back. Roll back manually after an interrupted run. Never print credential variables.

For contention use a separate disposable installation with a committed synthetic approved allocated test participant and two independent authorized sessions. Have A begin READ COMMITTED, call public.entry_action for manual admission with the current person, revision, occupant, confirmed true and a new request UUID. Hold the transaction. In B submit the same person with a different UUID. Verify B waits until A commits, reports already with A's timestamp and only one unreversed row exists. Repeat with a QR scan racing manual entry and with A rolling back. Reverse, retry the original request UUID and verify it cannot recreate the visit. A fresh request may check in. Race revocation against entry and verify the next request is denied. Destroy the disposable environment afterward.

## Browser acceptance

- Compare Owner, assigned attendance only, attendance plus records, export-enabled and revoked sessions across two events. Check direct POST denial and refresh after grant changes.
- Exercise empty and paged results, team search, two independent members, mobile keyboard navigation, reviewed corrections, withdrawal, duplicate, cancellation and payment reversal. Check former-occupant history after replacement. Check expired, rotated and wrong-event codes.
- Use HTTPS on phones or localhost on desktop. Test Safari and Chrome, rear camera preference, switching devices then restarting, permission denial, disconnect, tab hide, route change, offline errors and retry. Frames stay local. Each decode stops scanning until explicitly restarted. Use pasted code or manual lookup if unavailable. Refresh after an uncertain network result.
- Confirm preview fails, only the Owner sees issuance, private responses are no-store, and no URLs contain credentials. Check IST timestamps, Unicode, spreadsheet formula protection, selected columns, stale export refusal and anonymization.
