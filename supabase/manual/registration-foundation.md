# Phase 06B.1 installation and verification

Read the [architecture](../../docs/registration-architecture.md) and [Phase 06A checklist](registrations.md). No Google services, new credentials, dependencies, buckets or participant accounts are needed.

For installations through 010, follow [Phase 06B.2B installation and checks](registration-forms.md) before running the current general verifier. The foundation verifier supports both schemas. The permissions below describe 010. Migration 011 enables manage_forms for approved event sources only.

## Installation order

1. Confirm migrations 001–009 have already committed, including the corrected schedule trigger, and previous verification passed. Back up the target and try this first on a disposable staging project with the same schema and roles. Keep udvab_private outside exposed API schemas. Use the same trusted migration owner. Do not repeat bootstrap.
2. Before enabling the new pages, run only migrations/010_registration_foundation.sql once as a complete transaction. It briefly serializes membership changes, initializes empty grants for active administrators and leaves existing event rows, Owner assignment and public registration unchanged.
3. Run these read-only SQL files separately in order. Inspect every result set. If the SQL editor displays only the last result, inspect individual queries as well.
   1. manual/verification.sql
   2. manual/verify_team.sql
   3. manual/verify_schedule.sql
   4. manual/verify_updates.sql
   5. manual/verify_registration_foundation.sql
4. Require zero unexpected failures. Check any fixture-dependent skips individually. Review the actual grants, function bodies, policy expressions and exposed schemas. Catalogue checks verify structure and selected guard text only. They cannot prove identity, concurrency or runtime isolation.
5. Run npm run typecheck, npm run lint and npm run build locally, then npm run dev for the browser scenarios. Use separate real staging sessions. A migration-owner SQL session bypasses ordinary client restrictions.

If installation fails, retain the first error and roll back the failed transaction if the editor has left it open. Inspect migration history and the catalogue before retrying. For a confirmed rollback correct the prerequisite, then reapply the complete file. For a lost connection or an already committed installation verify what exists first. Keep the previous application version available, pause new policy administration and use a reviewed forward repair for any committed defect. Never drop participant tables, reset the database, rerun bootstrap or replay earlier migrations.

## Access contract

| Actor | Phase 06A event configuration | Registration policies | Delegation | Participant data |
| --- | --- | --- | --- | --- |
| Active Owner | Existing access | All events | Active admins only | No client endpoint |
| Active administrator | Existing access | Only manage_policy scope | None | No client endpoint |
| Revoked, unrelated or anonymous | None | None | None | None |

Capabilities are independent. Each has one scope. Global includes future events. Assigned capabilities use one shared nonempty selection. No overlapping global and assigned capability is accepted. A reset clears all scopes and assignments. Membership role or active-state changes discard grants and rotate the term revision. A new term never inherits a previous grant.

registration_access and save_registration_access require the Owner. registration_policy_events returns only eligible IDs. registration_policy and save_registration_policy require manage_policy on the exact event. Writes serialize with membership operations, derive the actor from the session and compare revisions. Policy writes lock the event and also compare its original timestamp. Audit entries use administrative identifiers, capabilities and revisions. There is no participant or financial payload. All nine private tables use RLS with no client policies or grants.

## Manual runtime checks

- [ ] Owner opens Team Management → Registration permissions. Select an active administrator by their verified account. Check previous and proposed scopes, event addition/removal summaries, explicit confirmation, additional global confirmation, cancel, save and reset. The Owner cannot be selected. Check the Owner-only audit feed.
- [ ] An administrator with no grants can still create/edit events, manage schedules and use Phase 06A registration settings. No policy action appears. Direct policy URL, crafted server action and direct RPC calls cannot grant access. Administrators cannot read or change anyone’s access configuration.
- [ ] Grant global manage_policy. Check existing and newly created events. Change to assigned-only for A. Check B is denied even after replacing the URL, target UUID, revision or form payload. Try unknown capabilities, overlapping scopes, missing assignments, invalid UUIDs and forged actor fields.
- [ ] Grant only view_records, then only attendance. Neither grants policy, export, payment or participant access in this phase. Confirm no private table reads, writes, history edits or connection metadata through anonymous, unrelated authenticated, administrator or Owner clients. Only approved RPC projections should work.
- [ ] Revoke during an open edit, then retry the same request. Verify denied access. Restore and reinvite separately. Check empty grants, stale permission revisions and that role transitions also clear delegated rights. Repeat across simultaneous sessions.
- [ ] Two Owner tabs edit the same administrator. Only the first save succeeds. Repeat with two policy editors including first creation and with an intervening event edit. Check reset cannot be overwritten by a stale tab. Review changes before retrying.
- [ ] Check free, unconfirmed and positive fees, manual UPI, venue and external methods. Reject paid-as-free and payment-based approval without payment. Change the event fee or format separately. Reopen the policy and verify incompatible settings are flagged. Confirm the source event remains unchanged on policy save.
- [ ] Test unlimited and positive capacity, invalid limits, waitlist with each promotion mode, individual versus team capacity, multiple entries default off, optional modification and withdrawal deadlines, midnight/noon IST and replacement review. Check unchanged timestamps retain precision.
- [ ] Confirm no automatic schedule announcement or event timestamp change after permission or policy writes. A real public schedule change must still prepare a draft. Recheck existing invitations, revocation, Google login, event registration editor and redirect eligibility, homepage, public events, schedule, notices, bookmarks and protected media.
- [ ] Check keyboard focus, menu dismissal, mobile layouts, long titles, refresh, hydration and error recovery. Confirm metrics still count events only. No payment, sync, capacity enforcement, notification, QR or participant workflow is active.
