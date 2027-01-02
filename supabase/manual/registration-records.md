# Participant records · Phase 06B.3

## Install

Start with a backed-up staging copy through 012. Review global and assigned **view_records** and **manage_records** grants before enabling the dashboard. No change to OAuth, signing keys, Supabase API schemas or environment variables. Keep udvab_private outside PostgREST. Disable request body, RPC argument, search, participant and response logging at every layer. Exclude /manage from analytics and caches.

Run these files in order as migration owner. The first file installs once, in one transaction. Allow for a registration table lock and digest backfill. The rest are read-only. Stop on any error or unexpected result.

1. `supabase/migrations/013_registration_records.sql`
2. `supabase/manual/verification.sql`
3. `supabase/manual/verify_team.sql`
4. `supabase/manual/verify_schedule.sql`
5. `supabase/manual/verify_updates.sql`
6. `supabase/manual/verify_registration_foundation.sql`
7. `supabase/manual/verify_registration_forms.sql`
8. `supabase/manual/verify_registration_sync.sql`
9. `supabase/manual/verify_registration_records.sql`

Do not replay 001–012 or reimport responses. Verify the original dummy references and counts. The records verifier checks the catalogue and runs private helpers against synthetic inputs. It cannot establish authorization or concurrency behavior for live sessions.

Run locally with Node 24 from the project root.

```sh
node --test tests/registration-sync.test.mjs tests/registration-records.test.mjs
npm run typecheck
npm run lint
npm run build
npm run dev
```

## Essential browser checks

Use Robo Race Lab and existing dummy teams in staging only.

1. As Owner, open the event from Overview → Participant records, Registrations, Events and Sync. Check reference, email, phone, team and member searches, filters, order, clear and paging. Search must stay out of the address bar. Check keyboard and narrow-screen layouts.
2. Open one team twice. Edit and discard a name, add and remove pending members, then save a correction with a reason. Check leader-inclusive limits and incomplete-team warnings. Confirm the original values and identity warning remain. Saving the other tab must give a conflict. Check actor, reason, affected fields and both timestamps without answer payloads in history.
3. With dummy edits on a test form, manually sync. Compare all three columns, reject, then repeat the unchanged sync. No reopened proposal or lost correction. For a later edit test a stale acceptance after another sync, then accept a valid latest proposal after confirmation. Check unchanged registration reference and checkpoint behavior.
4. For two dummy teams sharing a contact, mark distinct, reopen, link one as a duplicate and inspect both histories. Change a contact and recheck evidence. A name alone must never link teams. No record disappears. Reopen before changing the parent.
5. Save a mapping draft, edit a required flag and collection mode. Cancel a connection switch, then discard. Verify the saved state and existing version return with no mutation. Also check a confirmed-only mapping.
6. Repeat with scoped read-only, read plus manage, manage-only and sync-only administrators. Check links, direct routes and revoked access on the next request. Only read plus manage can change data. Verify unrelated event IDs fail.

## Database acceptance in an isolated project

Use ordinary authenticated RPC clients with synthetic fixtures. Never put a token or participant answer into SQL editor history. Exercise direct requests independently of the UI. Inspect sanitized results and compare revisions and histories before and after failed requests.

- Anonymous execution must fail. A verified administrator without event read access gets no authorized event entry and cannot call record_directory or record_detail for that event. A mismatched event and registration yields no detail. No direct private table access, including record_pairs.
- With view_records alone, change_record must fail with 42501. Repeat with manage_records alone. Revoke an assignment after reading and retry a previously valid write. Check no updates or activity. Use the Owner or both grants for remaining checks.
- Read record_detail(target,subject). Submit change_record(target,subject,expected,operation,reason,payload) with its revision as expected and config in payload. For correct, use fields containing only the changed text values. Optional members replaces the ordered pending slots. Try account_id, verified_email, role, raw member IDs, extra fields, blank reasons and oversize values. All must fail atomically. Confirmed, linked and anonymized fixtures cannot be rewritten. A partially anonymized response must also be masked in sync_workspace.
- Submit two writes with the same revision in separate sessions. Only one commits. Repeat with stale config and stale proposal key for accept/reject. Expect 40001 or a client conflict. Rejection must keep the observation hash and mapping identity. Metadata-only resync must leave it reviewed.
- With peer and peer revision in payload try self, another event, a stale peer, a noncandidate, a cycle and a chain. Verify rejection and no history changes. For valid duplicate, distinct and reopen decisions check both revisions rotate, both histories receive one entry and the global audit receives one sanitized entry.
- Check participant_request outside the allowed modification window. Staff corrections require a compatible policy. Incomplete records may remain under review. Proposal acceptance must fail for missing mandatory answers, invalid members, invalid phone or invalid size. No operation may alter verification, approval, payment, allocation, withdrawal or ownership.

## Operational limits

Each search is a POST with up to 100 characters and returns up to 12 records. Counters cover accessible imported records for the whole event. Contact matches count records needing comparison. The new review summary is independent of the original sync preview and historical import flags. Review after manual synchronization by reopening or refreshing the workspace. Benchmark large events before rollout because summaries evaluate the event and substring search scans its effective contact fields. Changes to Google Forms themselves and participant actions are outside this module.
