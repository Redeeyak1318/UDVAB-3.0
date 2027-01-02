# UDVAB database foundation

See [Google Forms authorization and rotation](manual/google-forms-connection.md) for Phase 06B.2A. No additional SQL is required.

The management dashboard, public Events, Schedule, Updates, Registration and homepage notices use Supabase. See [Registration management and verification](manual/registrations.md) for Phase 06A. For Phase 06B.1 see the [permanent architecture](../docs/registration-architecture.md) and [installation and verification guide](manual/registration-foundation.md). SQL never sends email. Use a disposable Supabase project for the first review. Keep the SQL Editor, migration credentials and service keys private.

**Existing installations through 011** — review the newly operational sync and view_records grants. Apply only migrations/012_registration_response_sync.sql. Follow [response sync setup and recovery](manual/registration-sync.md). Run manual/verification.sql, manual/verify_team.sql, manual/verify_schedule.sql, manual/verify_updates.sql, manual/verify_registration_foundation.sql, manual/verify_registration_forms.sql and manual/verify_registration_sync.sql in that order. Reuse the existing signing key and Forms OAuth configuration.

**Existing installations through 010** — review existing manage_forms grants, configure the separate signing key and apply only migrations/011_registration_form_mapping.sql. Follow [Forms setup, verification and recovery](manual/registration-forms.md). Continue with 012 before running the current general verification script.

**Existing installations through 009** — apply only migrations/010_registration_foundation.sql. Run manual/verify_registration_foundation.sql, then continue with the 011 instructions above. Keep udvab_private unexposed. Only policy editing and Owner-managed grants are active. The private record, member, field, source, history and sync tables have no client policies.

**Existing installations through 008** — review and apply only migrations/009_schedule_announcement_drafts.sql before enabling Phase 05. Continue with the 010 instructions above. Follow [the runtime checklist](manual/updates.md).

**Existing installations through 007** — apply migrations/008_schedule_activities.sql first, then follow the 009 instructions.

**Existing installations through 006** — first review and apply migrations/007_team_invitations.sql, then follow the 008 instructions. Do not repeat bootstrap. See [Team rollout and verification](manual/team.md) before enabling email.

## Installation order

1. Review existing policies, grants and schema ownership. This is a first installation, not a reset or an upgrade over tables with the same names. Use the trusted migration role (normally postgres) with access to Auth metadata and permission to create Storage policies. Keep udvab_private out of the Data API exposed schemas. Review the schema-wide revocation of CREATE on public for PUBLIC, anon and authenticated in 001 if sharing the project.
2. Apply migrations/001_initial_schema.sql, then 002_security_policies.sql. Use one migration mechanism. Each file includes a transaction and is meant to run once. Do not mix manual application with a second CLI replay.
3. In Dashboard → Storage → Buckets → New bucket, create **event-posters**, **announcement-images** and **branding** separately. Leave Public off. Enable Restrict file size and enter 5 MB (5,242,880 bytes). Enable Restrict MIME types and allow only image/jpeg, image/png and image/webp. Save each bucket. Verify the project upload limit permits 5 MB. For existing buckets use Edit bucket and review existing objects, grants, policies and outstanding signed URLs first.
4. Apply 003 through 010 in order using the same trusted migration role. Migration 006 expects the project's existing public.rls_auto_enable() function. Check this prerequisite on new projects. Keep API access closed until installation completes. Complete the 011 and 012 installations and run the seven manual verification scripts in the order above and review every result set. If the editor only shows the last result, select the first WITH query separately, followed by the ownership check and inventories. Expect zero structural failures and 0/0/0 before bootstrap or 1/1/1 afterwards. Only registration_form is an anonymous public RPC. The private publication predicate is also executable by anon for RLS. It takes scalar inputs and has no table access. Keep udvab_private unexposed. A PASS checks catalogue metadata and owner counts only. Inspect actual policy expressions, other Storage grants, index definitions and Auth session behavior separately.
5. Later, configure Google as the sole organizer sign-in provider. Disable other providers, anonymous sign-ins and identity linking for this deployment. Test a real Google login in staging. Check the managed Auth schema has sessions.not_after, identities.identity_data with verified Google email, and signed session claims session_id, app_metadata.provider = google and amr containing method oauth. The checks intentionally deny missing or mixed-provider evidence. Never use user_metadata as authority. Check fresh OAuth login creates a new session. A token refresh alone must not count as reauthentication.
6. Privately verify Raktim Sonowal and independently confirm his Google email and matching Auth user UUID. Only then fill both placeholders in a private SQL Editor copy of manual/bootstrap_owner.sql and run it once as the privileged operator. Do not save populated scripts in source control. Repeat verification. Owners, active owners and bootstrap count should each be one. A second bootstrap must fail. There is no recovery endpoint or automatic promotion.

## Data contract

Use explicit SELECT column lists from migration 002. A wildcard query can fail because staff attribution and registration_url are deliberately excluded. Request only permitted columns in mutation responses. The server supplies UUIDs, attribution and timestamps. Only approved public coordinator contact data belongs in events. Settings are private by default. Never store secrets in settings, content, object names or links.

Map snake_case to the existing types. starts_at and ends_at map to startDateTime and endDateTime. event_date derives from the start in Asia/Kolkata. Schedule rows combine event projections with independent schedule_activities records. Missing timing is unknown. schedule_override covers cancelled and postponed. Keep fees in rupees, with zero meaning free and null meaning unknown. Store object keys, not signed URLs. Use unique filenames under immutable prefixes, for example a UUID directory and a fresh UUID filename with a lowercase extension.

### Publication contract

The database evaluates udvab_private.is_publication_visible at statement time. Both scheduled and published become readable at published_at, inclusive, and disappear at expires_at, exclusive. A null expiry means no expiry. Missing or nonfinite release dates fail closed. Draft and archived rows stay private. A related event must pass the same check. The stored status does not change. No job, database write or administrator action is needed at release.

Frontend integrations must query with anonymous RLS for public pages, detail URLs, search, feeds and media. Staff sessions have additional draft visibility. Do not filter for published alone, or exclude due scheduled rows during mapping. Do not rely on browser time or database change notifications for time boundaries. Refresh open pages within 60 seconds, revalidate on visibility changes and prevent stale cache entries across release or expiry. Public Events uses anonymous reads. See [Phase 03B and 03C configuration and verification](manual/public-events.md) for event visibility and protected posters. Order both feeds by pinned first, then published_at descending and id ascending. Urgency is independent.

Call registration_form(event_id) for the current public link. Null means no action. editor_form(event_id) is for authorized editors only. Use canonical lowercase HTTPS hosts and Google responder paths. Confirm ownership and destination of shortened links manually. A URL syntax check cannot establish the redirect target.

- Explicit open requires a validated form and permits a null deadline. Respect a configured opening even with the override. A configured deadline closes the link at that instant.
- Automatic opening with no override requires both a due opening and a future deadline. A URL alone, a missing opening or an incomplete automatic window never enables a form.
- Visibility, cancellation, manual restrictions, full capacity, walk-in and completion checks still apply. Migration 008 makes registration_form return NULL for both cancelled and postponed events. For an open-ended registration omit deadline alerts. The public registration directory uses the same anonymous event service and eligibility checks as Events. Only the authorized editor reads editor_form. No registration clicks are counted as submissions.
- The form owner must separately close responses in Google Forms. Phase 06B.1 does not import participant data. Never put it into public event fields or general audit records.

## Media delivery

Map event-posters to events.poster_path, announcement-images to announcements.image_path and branding to site_settings.branding_path. Resolve content using the same anonymous RLS query as the public detail page, including linked event visibility and is_public for settings. Scheduled media is eligible only during its parent's visibility window. An owner or staff session must never stand in for that public query. Return 404 before fetching when the lookup fails. Test release and expiry without changing any records.

Staff use the Storage API with their own session. Both roles can manage posters and notice images. Only the owner manages branding. These policies rely on the managed Storage API roles and RLS being enabled. Do not grant general SQL writes on storage tables. Bucket size and MIME restrictions are enforced by Storage. Before publication, validate decoded bytes, dimensions, type and authorization using a trusted upload path. Treat MIME headers as untrusted.

Direct public object access is intentionally denied, including for published images. Public Events uses a trusted server media endpoint at /api/events/[id]/poster. Updates uses /api/updates/[id]/image with the same anonymous visibility check, including the linked event and standalone activity. Accept a content UUID and fixed media kind only. Resolve the exact object key on every request using anonymous RLS on events, announcements or explicitly public site_settings. Reject absent rows and paths. Privately fetch only that bucket and key on the server and stream with Cache-Control: private, no-store. Do not expose a service credential, accept arbitrary keys, issue durable signed links or use a cache that outlives unpublication. Never reuse published keys for draft replacements. Staff must not distribute signed URLs. Previously downloaded copies or existing signed URLs cannot be recalled by RLS.

## Administrative operations

Use authenticated RPC calls. Membership is keyed by auth.users.id. Authorization checks the current session, Google identity and live membership. Direct client writes to membership, invitations, transfers and history are unavailable. Management RPCs require short READ COMMITTED transactions so authorization after a lock wait sees concurrent changes. Public wrappers call fixed private routines with no direct client EXECUTE. Recheck failures after a concurrent request rather than blindly retrying.

- The Owner creates a 48-hour invitation with invite_admin(recipient_email). Share only the generic /manage/invitation link. After Google sign-in, my_admin_invitation() resolves the matching offer. Explicit confirmation calls accept_invitation(invitation_id). The UUID identifies a request and does not authorize access. revoke_invitation(invitation_id) invalidates it.
- Owner calls set_admin_active(member_id, enabled) to revoke or restore an admin. Revoking the recipient cancels a pending transfer. Existing sessions lose staff permissions on the next request. Never delete Auth accounts with membership history.
- Owner signs in again and calls initiate_transfer(recipient_id) for an active admin. The recipient views their pending request, signs in again and explicitly calls accept_transfer(request_id). Both actions require a Google session created within ten minutes. Require a fresh Google challenge in the future UI and verify provider behavior before launch. Session age alone cannot prove a new password prompt. The owner may call cancel_transfer(request_id). Requests expire after 24 hours. A new request retires an expired one. Acceptance changes both roles atomically and retires outstanding invitations. The former owner remains an active admin. No other succession is provided.
- The owner can read audit_logs. History records identifiers, changed column names and selected state transitions. Invitation IDs are not secrets. No raw content snapshots, addresses, tokens or form links are logged. Privileged database operators bypass client restrictions. Keep those credentials outside all browsers.

## Manual staging checks

Use separate actual sessions through the API, not privileged SQL Editor reads, to test RLS. Use non-production test data only.

| Principal | Expected behavior |
| --- | --- |
| Visitor and unrelated authenticated user | Only eligible rows and public settings. Try hidden slugs, future timestamps, expiry, linked drafts, attribution columns, closed forms and private object downloads. No writes or history. |
| Invited Google user | No staff rights before acceptance. Try mismatched accounts, expired, reused and revoked IDs. Only matching live acceptance succeeds. |
| Active admin | Edit content, change publication and manage permitted media. Reject branding, settings writes, management RPCs, direct role changes, audit access and attribution spoofing. |
| Revoked admin | Retry writes, private reads and uploads with the same JWT. All staff access must fail. Restore and recheck. |
| Owner | Manage settings, branding, invitations and audit reads. Reject owner suspension, second owner, direct membership changes and log tampering. |
| Transfer parties | Test stale sessions, cancelled and expired requests, revoked recipient, concurrent acceptance versus cancellation and duplicate acceptance. Exactly one active owner must remain. Check both role changes and transfer history. |

Also test invalid image types and oversized uploads, malformed and editor form URLs, opening and closing boundaries in IST, failed writes rolling back audit rows, and private media after unpublishing. Repeat verification.sql after each installation stage where all referenced objects exist.

In staging, repeat anonymous requests before, at and after release and expiry for both scheduled and published rows without editing them. Include a live notice whose related event is still hidden. Compare registration_form for explicit open without a deadline, future opening, expired deadline, incomplete automatic windows, full, cancelled, postponed, closed, walk-in and completed cases. Confirm the Auth column types before deployment if the project uses a different Auth version. Missing fields or claims require compatibility review, never bypassing Google verification.

## Phase 06B.3 · Participant records

After 012, apply only `supabase/migrations/013_registration_records.sql` before updating the dashboard. Review existing records grants first. Follow [installation and verification](manual/registration-records.md), including the new read-only `supabase/manual/verify_registration_records.sql`. Keep private schemas unexposed. No new secrets or reimport.

## Phase 06B.4 · Registration decisions

Apply `supabase/migrations/014_registration_decisions.sql` once after 013 with the same migration owner. Review existing decision and payment grants before rollout. Follow [installation and acceptance](manual/registration-decisions.md) for the full verifier order. The read-only verifier is `supabase/manual/verify_registration_decisions.sql`. Never run the separate fixture script on production. No new environment variables, reimport or automatic processing of existing records.

## Phase 06B.5 · Notifications and exports

Apply `supabase/migrations/015_registration_notifications_exports.sql` once after 014. Review existing export grants first. See [installation, permission and recovery procedures](manual/registration-notifications-exports.md). Use `supabase/manual/verify_registration_notifications_exports.sql` for read-only inspection. The separate transactional fixture is strictly for an empty disposable local database. No historical mail is scheduled. No new credentials are required.

## 016 · QR passes and attendance

After 015 review grants, then apply `supabase/migrations/016_registration_attendance.sql` once. Run `supabase/manual/verification.sql` and `supabase/manual/verify_registration_attendance.sql` for read-only checks. See [attendance setup and recovery](manual/registration-attendance.md) for browser packages, operator access, expiry and the separate disposable-only test. No new secrets or background tasks.

## 017 · Owner registration privacy

After 016 apply `supabase/migrations/017_registration_retention.sql` once. Then run `supabase/manual/verification.sql` and `supabase/manual/verify_registration_retention.sql` for read-only checks. No registration is processed at installation. Review [the retention runbook](manual/registration-retention.md) for the Vault key lifecycle, manual confirmation, external copies and isolated testing. Never run `supabase/manual/test_registration_retention.sql` on production or shared data.
