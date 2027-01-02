# Registration privacy · Phase 06B.7

## Installation

Migrations 001–016 must already be installed. Use the original migration owner, Supabase Vault and pgcrypto in extensions. Keep the existing server-only GOOGLE_FORMS_SIGNING_KEY matched to Vault udvab_form_signing_key. No new environment variable, package, OAuth permission, mail configuration or scheduled job is needed.

1. Apply supabase/migrations/017_registration_retention.sql once in a quiet window. It generates an independent suppression secret inside Vault. Never display it. Installation does not process any registrations.
2. Run supabase/manual/verification.sql and then supabase/manual/verify_registration_retention.sql. These read-only checks inspect grants, triggers and installation metadata. They do not prove runtime access control.
3. Run the following additional read-only checks for earlier modules in order.

   - supabase/manual/verify_registration_foundation.sql
   - supabase/manual/verify_registration_forms.sql
   - supabase/manual/verify_registration_sync.sql
   - supabase/manual/verify_registration_records.sql
   - supabase/manual/verify_registration_decisions.sql
   - supabase/manual/verify_registration_notifications_exports.sql
   - supabase/manual/verify_registration_attendance.sql

Do not reset the database or rerun previous migrations. Keep migration 017 in place even if the UI is rolled back. Rolling back suppression after an erasure can reimport personal data.

## Owner workflow

Open Registration privacy from an event's registration tools at /manage/dashboard/registrations/[id]/retention. Neither ordinary registration capabilities nor admin status allow access. Page and action guards, the server service's Owner check and a signed RPC independently restrict access. The RPC uses the organizer's authenticated Supabase session. The signing prefix is specific to retention. Confirmation requires the current Owner and a Google session created within ten minutes. Refreshing a JWT does not reset that window. Sign out, sign in again and create a new preview when necessary.

Every event starts in manual mode. Review is permitted after the recorded event end. The optional delay is 1–3650 elapsed 24-hour days from that instant. Review dates display in IST. No setting schedules deletion. Publication or registration closure alone does not establish completion. Missing dates, cancellation, postponement, upcoming and ongoing events block processing. Cancelled events need separate review outside this workflow. Never change dates simply to bypass a safeguard.

Finish running synchronizations and resolve the event waiting list. Resolve pending approvals, duplicate reviews, outstanding corrections, withdrawal or removal requests and payment discrepancies first. A primary record stays blocked while a duplicate child depends on it. Shared paid references require reconciliation. Some protected or unresolved records can remain blocked indefinitely. Reconcile claimed deliveries through notification management. Recent attempts block erasure for 24 hours to preserve the existing mail limit. Do not force-clear locks or attempts.

Select a fixed reason. Individual requests require the exact registration reference. Check the participant record separately before selecting it. A team selection covers every member. A batch selects the first 25 eligible references in UUID order across all pages. A preview shows the event, scope, effect on people, passes, messages and aggregate counts. Review carefully, acknowledge and type ANONYMIZE. The latest preview for the event replaces any previous one. It expires after five minutes. Changing records, session, Owner, policy, event or selection invalidates confirmation. No preview executes erasure.

Each successful batch consumes its challenge and commits atomically. Review the remaining counts and request another preview to continue. No automatic retries. After an interruption refresh the workspace, inspect recent operations and check the current reference before acting again. If processing failed, that transaction rolls back. Completed batches remain irreversible. A preview created on an event without a stored policy initializes its manual policy. Refresh if another tab now holds an obsolete revision.

## Data boundaries

The transaction writes suppression tags before removing the selected registration rows and their private dependents. It removes original, proposed and managed answers, payment references and stamps, member identities, account links, contacts, provider response identifiers and timestamps, histories, duplicate evidence, visit and pass rows, notification bindings, attempts and outstanding intents. Peer history loses its link to the erased record. It does not erase other registrations for the same person. No membership, payment decision or queue advancement is performed on surviving records. Events, form definitions, mappings, Auth accounts, organizer permissions and credentials remain intact. Future participant account views must respect the same absence and suppression boundary.

Current directories, exports and operational counts cover surviving records only. Changes to the exported projection invalidate confirmation. The privacy ledger separately records the Owner, event, time, reason, policy, scope and totals for registrations, people, approvals, verified payments, allocated places, active visits, passes and suppressed notices. Allocated participant and team units remain reserved in used_places even on reopening. No individual attendance history or payment reference is retained there. Previous organizer audit entries retain their existing action metadata, timestamps, actor and disconnected target UUIDs for accountability. Event-level or small-group counts can still permit inference. Treat the ledger, audit trail and suppression material as restricted pseudonymous information.

The suppression tag uses HMAC-SHA-256 over the stable Google Form ID and the provider response repair digest. A new connection UUID, updated answers, new mapping and historical traversal cannot bypass the same form/response pair. A genuinely new response ID or copied form is a different submission. The importer counts suppressed responses as unchanged and deduplicates exact retries. It cannot identify a malformed response without a usable provider ID. Matching provider failure keys are removed and blocked. Attributable observation digests are rekeyed for retry continuity. Unattributable older observation hashes, malformed-input failure digests, traversal IDs, cursor tokens, timestamps and aggregate sync counters remain restricted for checkpoint integrity. No raw failure payload is added.

The suppression secret udvab_retention_v1 is generated by the migration and pinned by Vault UUID and verifier. Keep Vault, its encryption keys, the pin and the suppression table together in protected backups. Signing credential rotation is independent. Never overwrite the suppression secret. A missing or mismatched key stops protected imports. Restore the original key material and binding before resuming. One-way tags cannot be recomputed without original identities. A planned rotation needs a separately reviewed multi-key lookup retaining old keys. Do not purge tags while reimport is possible.

UDVAB cannot recall delivered mail, downloaded CSVs, old browser views, external logs or backups. Google Forms, Sheets and Drive are outside this operation. No remote changes are made. Review external copies and backup retention separately. Never restore an old backup into service without reconciling subsequent erasures and suppression state first. This is an operational policy, with no legal compliance guarantee.

## Verification in isolation

Run locally with Node 24.

```
npm run typecheck
npm run lint
node --test tests/registration-retention.test.mjs
node --test tests/registration-*.test.mjs
npm run build
npm run dev
```

**Disposable PostgreSQL only.** Never run supabase/manual/test_registration_retention.sql on production, shared staging or any database with real data. Use a dedicated empty local installation through 017, matching disposable signing configuration, a freshly signed-in test Google Owner and an active signed-in test Admin. The script checks the environment and uses the existing test sessions. Set `set udvab.test_environment = 'disposable';` in that same disposable SQL session before the fixture. The transaction creates synthetic data and rolls back. Roll back manually on interruption. The fixture exercises the private operation behind the signed RPC and rejects unsigned requests. Check the positive server signature through the application.

For two-session checks, on a separate synthetic installation preview in A and change a decision or claim delivery in B. A must fail or remain blocked. Confirm the same preview concurrently from two tabs. Exactly one operation may commit. Race a backfill against confirmation and verify the event lock serializes the operations and no erased response returns.

## Browser acceptance on synthetic data

- Check the Owner link and direct-route denial for an Admin with all capabilities.
- Verify manual defaults and custom days, IST boundaries, missing dates, cancelled and postponed events.
- Check narrow layouts, keyboard focus, Escape, page navigation and busy feedback.
- Test old sign-in, five-minute expiry, changed scope, changed policy, changed registration, replay and interrupted confirmation.
- Verify a single team, outstanding notices, QR denial, attendance and registration exports, reserved places and an unrelated registration.
- Process more than 25 eligible records and verify a new explicit preview is required. Repeat an edited historical import with the same Google response ID.
