# Registration notifications and exports · Phase 06B.5

## Install and verify

Start with the verified database through 014. Back up and rehearse on a disposable project. Review current global and assigned export_records grants before rollout because they now permit downloads in combination with view_records. New manage_notifications defaults to off for administrators. Keep udvab_private and Vault outside the exposed schemas. Disable body, participant, token and RPC argument logging in application and infrastructure. Use the same trusted migration owner that installed the earlier registration functions.

Run in order, once for the migration and as needed for the read-only verifiers.

1. `supabase/migrations/015_registration_notifications_exports.sql`
2. `supabase/manual/verification.sql`
3. `supabase/manual/verify_team.sql`
4. `supabase/manual/verify_schedule.sql`
5. `supabase/manual/verify_updates.sql`
6. `supabase/manual/verify_registration_foundation.sql`
7. `supabase/manual/verify_registration_forms.sql`
8. `supabase/manual/verify_registration_sync.sql`
9. `supabase/manual/verify_registration_records.sql`
10. `supabase/manual/verify_registration_decisions.sql`
11. `supabase/manual/verify_registration_notifications_exports.sql`

Expect a committed migration, PASS results and no unexpected grants. Stop on failure and roll back an open failed transaction. If already committed, preserve the database and resolve with a reviewed forward correction. Never replay earlier migrations, reimport or backfill notices as a repair. No registration was meant to receive an intent just for existing before 015.

## Permissions

Owner has all capabilities. Every administrator needs active verified organizer membership and view_records in the event. The Owner can additionally grant manage_notifications for queue access, manual processing and retry, or export_records for standard exports. The payment report, payment column, expected fee and payment filtering require verify_payment in addition to both export prerequisites. All use the existing global and assigned scopes. No other capability grants delivery or export rights.

## Mailbox and recovery

Reuse GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER_EMAIL and APP_URL, the existing Gmail send-only grant and validated application origin. Use the existing GOOGLE_FORMS_SIGNING_KEY and matching Vault entry udvab_form_signing_key exactly as provisioned for 012. Notification commands have a separate signed message prefix. Never expose these values. No extra scope, secret or delivery provider is needed. No send runs at startup or during import.

One history transaction generates at most one combined intent per registration. Approval can be combined with allocation or queue entry. Delivery requires a confirmed individual or team leader in slot zero with confirmed membership, a linked account and verified Google sign-in email matching the current Google identity. A typed email, an imported respondent, an additional member, an identity acknowledgement and an organizer edit never suffice. Unverified imports remain blocked. A future account link must create a freshly authorized notice for current state if desired. Do not replay old blocked mail.

**Process next may send real mail.** It claims one eligible queued message for the event, independent of display filters. The mailbox grant is refreshed before the second database check. The database rechecks actor, assignment, recipient binding, current registration and lease. A one-use ticket rotates before calling Gmail. Delivery is external to PostgreSQL. The final provider call can race a later revocation or withdrawal after the last check. No exactly-once delivery guarantee is possible.

- Reservations last 60 seconds. Refresh for current status. On the next processing request, up to 30 expired leases for the event are reconciled. Before dispatch, interruption is retryable. After dispatch starts, interruption has an unknown outcome.
- At most three attempts per notice, at least one minute before explicit retry. Registration mail is limited across events to 10 reservations per minute and 100 per rolling day. Invitation delivery retains its separate controls.
- Configuration and authorization errors require the Owner to check the dedicated mailbox authorization and refresh token, particularly with a Google project in Testing. After fixing the grant or a temporary refusal, refresh and retry eligible failures. Permanent failures stop. Superseded or protected messages cannot be redirected.
- Gmail acceptance means accepted for sending. Unknown outcomes, including send timeouts, server failures or lost completion acknowledgements, have no retry button. Check the dedicated mailbox manually. Do not reset leases, copy payloads or resend blindly.
- Future scheduled processing must use a separately reviewed worker identity and the same eligibility checks, leases and rate limits. No scheduler is installed.

## CSV handling

Reports cover summary, roster, teams including leaders, approved and allocated entries, waiting list and payment status. Contacts are optional, reported and unverified. Membership and account status are separate. Active member rows and effective organizer-managed answers supply the projections. Anonymized registrations or members exclude the registration. Payment references, raw answers, internal IDs other than the registration reference, provider identifiers, audit notes and secrets never appear.

Preview and download are same-origin POSTs. Preview returns counts and a snapshot digest. Confirmation rechecks permissions and the selected result. If anything relevant changes, review again. SQL limits each projection to 2,000 rows and 4,000,000 bytes of JSON values before CSV encoding. Narrow the filters or select fewer fields if exceeded. There is no partial download. CSV uses UTF-8 BOM, quoted fields, CRLF records, formula protection and IST timestamps. Treat spreadsheets as sensitive, verify phone and ID formatting when importing into Excel and remove local copies according to organizer policy. Only generation metadata is audited. No public file or persistent export copy is created.

## Local checks

```sh
node --test tests/registration-sync.test.mjs tests/registration-records.test.mjs tests/registration-decisions.test.mjs tests/registration-notifications.test.mjs tests/registration-exports.test.mjs
npm run typecheck
npm run lint
npm run build
npm run dev
```

The Node tests use synthetic content, mocked provider responses and source contract checks. The catalogue verifier does not exercise runtime privileges.

**Disposable isolated database only.** Never run fixture scripts against production, a shared environment or real participant data. Start with an empty local Supabase database through 015 and one signed-in synthetic Google Owner session, with no events or registrations. In the same migration-owner session set `set udvab.test_environment = 'disposable';` then run `supabase/manual/test_registration_notifications_exports.sql`. It simulates the test session, runs actual transactional database functions, uses the private handler to simulate delivery without Gmail, tests invalid signature rejection and ends with ROLLBACK. Expect no exceptions or persisted writes. If interrupted, roll back and disconnect. This does not prove the live credential exchange or independent-session locking. In a disposable harness with the provider mocked, race two authorized claims on one eligible notice and confirm only one reservation, then revoke the assignment before dispatch and expect denial.

## Essential browser checks without sending mail

1. On staging Robo Race Lab, make a new dummy decision. Confirm one combined intent, an unverified recipient blocked, no historical backfill, correct counters and synthetic previews. Check narrow screens and keyboard navigation.
2. Compare view-only, notification, export and payment scopes including direct routes, a different event and revoked grants. Never use Process next or Retry against a live mailbox during testing.
3. Preview a small roster, change an included value in a second session, confirm stale download rejection, then review again and inspect the synthetic CSV. Check Unicode, formula protection, selected columns and missing financial fields for restricted users.
