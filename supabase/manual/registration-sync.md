# Google Forms response sync · Phase 06B.2C

## Installation

Start with the verified installation through 011. Back up the database and rehearse in a disposable project. Review existing global and assigned **sync** and **view_records** grants before deploying. These previously reserved grants become operational. Keep udvab_private and Vault outside exposed API schemas. Use trusted migration credentials only in the database administration environment. Disable body, query-string and authorization tracing on the app, proxy and API clients. Never paste envelopes into logs or SQL history.

Reuse the verified Forms OAuth grant, existing Supabase client configuration and the existing GOOGLE_FORMS_SIGNING_KEY. Vault entry udvab_form_signing_key and server setting use identical lowercase 64-character hex **text** as UTF-8 key bytes. No service-role key, new environment variable, OAuth consent, package or scheduled task is required. Review privacy notices and retention before importing any live information.

From supabase/ run these files individually, in order, as migration owner. Only the first writes schema changes.

1. migrations/012_registration_response_sync.sql
2. manual/verification.sql
3. manual/verify_team.sql
4. manual/verify_schedule.sql
5. manual/verify_updates.sql
6. manual/verify_registration_foundation.sql
7. manual/verify_registration_forms.sql
8. manual/verify_registration_sync.sql

Inspect every result set. Require no unexpected failures. Catalogue checks do not prove runtime identity, signature matching, concurrency, privacy or API access. On failure roll back the unfinished transaction and diagnose prerequisites. For committed installations disable the sync UI and grants and use a forward fix. Do not replay migrations, reset checkpoints by hand, delete registrations or change the shared OAuth grant.

From the repository root with Node 24, run:

```
node --test tests/registration-sync.test.mjs
npm run typecheck
npm run lint
npm run build
npm run dev
```

Tests use synthetic data without credentials or network. The edit classifier tests specify the expected database decisions. They do not execute PostgreSQL. Verify the actual signed write path separately.

## Operation and recovery

Use Registrations → event actions → Registration sync. The Owner explicitly confirms the first historical import. Each action processes one bounded page. Choose Continue scan until completion. Reopening the page shows persisted progress. An unfinished run has no background process. Wait up to 120 seconds after an interrupted claim, refresh, then resume. A fresh Owner historical scan can supersede an abandoned scan after the lease expires. Historical retries remain Owner-only.

**Sync now** uses the current connection's latest fully successful run start minus ten minutes with an inclusive UTC timestamp filter. Each continuation uses the original filter and private Google page token. The filter does not guarantee discovery of every historical edit or provide a consistent snapshot across pages. Use a full historical scan periodically and after restoring an old connection or changing mappings. No provider ordering or response count is assumed. Missing entries do not establish withdrawal.

- For quota and network failures wait before retrying. For authorization errors have the Owner test the OAuth grant. For permissions or missing forms check sharing with the dedicated account. Restore access before retrying.
- A rejected page token restarts traversal of the same window on Retry. The observation ledger prevents double counting. A malformed page holds its cursor. A malformed submission instead creates a private failure digest. Continue to later pages, even with unresolved observations. At the end, an unresolved scan stays partial and leaves the successful checkpoint unchanged. Retry starts at the beginning of that window. A new Owner historical scan also checks outstanding failures for the same connection. A valid record on a later traversal repairs a matching provider key. For missing IDs, the response body excluding the ID must match exactly after object-key ordering. No identity is inferred. If a record disappears or cannot be matched, leave the failure open for investigation. Never reset the ledger or declare success by hand. For a response too large for the bounded reader review the source or deploy a smaller internal page size and rescan. Never silently skip an unresolved page.
- Eligibility, participation, policy, active source or confirmed mapping changes invalidate running work. Saving an unconfirmed mapping draft or editing only descriptions and posters preserves it. Losing effective sync access invalidates the affected lease. Another authorized operator may resume. Refresh form structure, resolve changes, review the approved version and start again. Previous commits remain. If Google changes during a page, fresh checks on both sides of retrieval block the batch on observed structural differences. Google and PostgreSQL cannot participate in a single transaction.
- Examined counts distinct observations per run, keyed by response ID, timestamp and normalized content fingerprint. New and updated are registration inserts and later content edits. Skipped includes unchanged observations, older responses, protected identities and non-edit conflicts. Review counts observations requiring attention and overlaps these categories. Failures count distinct unresolved observations across the connection at that attempt. Page count restarts on a new traversal. Record counters remain deduplicated within the run. A run can fail before reading records. The event review count counts registrations once across all sources.
- The preview displays the original reported name, masked respondent contact, reported team size and import review reasons. No current Google setting proves a past respondent's identity. Every import in this phase stays in review. No eligibility, payment, membership, approval or capacity decision follows from a scan. Outside-window checks compare creation time with currently known bounds only. A historical window is never inferred.

## Robo Race Lab acceptance

Use an isolated private event with dummy submissions and authorized test accounts. Do not submit real student information.

- **Owner baseline** — Verify the existing active connection, compatible confirmed policy, verified email and leader/member mappings. Keep the event private and registration closed. Check explicit confirmation and cancellation. Import a dummy team, continue across pages, verify one submission per team, original names, masked contacts, IST times, pending review and no public changes.
- **Repeat and edit** — Repeat the scan, then submit or edit a dummy response. Check incremental and full reconciliation preserve the reference, distinguish new IDs from edits and keep original information pending review. Try a second team with an overlapping contact. Check the review flag and separate submissions.
- **Interruption** — Race two tabs, interrupt a request, refresh and resume after lease expiry. Test access loss, mapping changes, a stopped accepting flag and a temporarily unavailable provider. Verify no false success, no duplicated page counts and no advancement past failed work.
- **Permission isolation** — Check Owner, assigned sync-only, assigned view-only, manage_forms-only, unassigned and revoked profiles. Test direct route, RPC and action access for another event. Sync-only must never receive the preview or retry historical work. View-only cannot initiate work. Revoke mid-run and verify the next protected request is rejected.
- **Privacy and regression** — Check audit summaries, keyboard, mobile and preview pagination. Inspect only sanitized output. Verify protected public redirects, OAuth, mapping, registration settings, Gmail and public pages are unchanged. Verify no raw answers, tokens, cursor, approval counts or participant statistics appear publicly.

Provider documentation: [List responses](https://developers.google.com/workspace/forms/api/reference/rest/v1/forms.responses/list) and [response format](https://developers.google.com/workspace/forms/api/reference/rest/v1/forms.responses).
