# Registration decisions · Phase 06B.4

## Installation and recovery

Start with a verified installation through 013. Take a backup and rehearse on a disposable Supabase project first. Review global and assigned view_records, decide and verify_payment grants. Existing grants become operational. Use the same trusted migration owner as 013. Keep udvab_private unexposed and keep request bodies and participant data out of application, proxy and database logs. No new secrets, services or packages.

Run the following in order. Only the first is a migration. Do not replay 001–013. Install before using the updated dashboard.

1. `supabase/migrations/014_registration_decisions.sql`
2. `supabase/manual/verification.sql`
3. `supabase/manual/verify_team.sql`
4. `supabase/manual/verify_schedule.sql`
5. `supabase/manual/verify_updates.sql`
6. `supabase/manual/verify_registration_foundation.sql`
7. `supabase/manual/verify_registration_forms.sql`
8. `supabase/manual/verify_registration_sync.sql`
9. `supabase/manual/verify_registration_records.sql`
10. `supabase/manual/verify_registration_decisions.sql`

Expect a committed migration, PASS results, zero failures and no unexpected grants. The catalogue checks and synthetic helper probes do not establish runtime permissions or concurrent correctness. Stop rollout if a check fails. Roll back any open failed transaction. If already committed, preserve the backup and resolve with a reviewed forward fix. Do not drop columns, replay imports or repeat an uncertain decision. Refresh the workspace and inspect history first.

## Access and operations

| Effective grant in the event | Access |
| --- | --- |
| Owner | All operations |
| view_records | Read records, summary, blockers and state |
| view_records + decide | Manual decisions, identity acknowledgement, withdrawals, allocation, promotions and single-entry evaluation |
| view_records + verify_payment | Read submitted references and payment review information, verify, reject and reverse payments |
| view_records + manage_records | Correct effective records and resolve pairs |
| manage_policy | Configure policy only |
| Other individual grants | No participant workspace |

Each request uses authenticated Supabase access and current assignments. Historical payment actions remain in record history. Raw transaction references in mapped payment fields require verification access. Generic custom answers are participant-controlled. Avoid collecting payment information in unrelated questions.

- **Approval** — Manual approval requires no blockers. Imported records need a separate explicit identity acknowledgement. Account ownership stays unproven. Automatic and payment policies additionally require confirmed linked identities for every member, clear import warnings and, for payment approval, verified payment. Manual review remains available. Reopen a rejected entry before reconsidering it. Evaluate policy checks one record at a time. No import, migration or scheduled job approves entries.
- **Payment** — Free entries show not required. Pending configuration blocks approval. Positive fees use PostgreSQL numeric arithmetic per team or per reported participant including the leader. UPI and external fees require manual verification. Venue payment can remain pending unless approval depends on payment. Check evidence outside UDVAB. A reference or screenshot is insufficient. Same-event reuse, normalized for case, whitespace and hyphens, requires explicit reconciliation. A changed fee, basis, method or overlap set can make a verification stale. Recheck evidence. Payment rejection or reversal reopens affected approvals and releases reserved places. There is no bank verification or refund.
- **Capacity** — Unlimited or finite, measured in teams or participants. Approved entries receive a whole place if space and priority permit. Otherwise they queue when enabled or remain unallocated. Used capacity follows existing allocations and the current unit. Reductions preserve reservations and block further allocation until space exists. Review stale or blocked reservations before deliberately reopening. Policy saves do not bulk-process the event. After raising capacity use Process queue or manual promotion. Disabling the queue prevents new joins. Existing entries retain priority and can be promoted manually.
- **Queue** — Entry time and registration UUID order all waiting entries. Skip ineligible entries, never skip an eligible oversized head. Automatic batches run on trusted releases and applicable decisions or corrections. Each pass moves up to 20 entries. Use Process queue for the next batch. No override or background worker.
- **Withdrawal** — Acceptance of an existing request requires an enabled, unexpired request window. Decline can close an expired request. Administrative withdrawal is a separate authorized action. Completed withdrawals release once, preserve payment history and remove queue priority. Reinstate returns to pending review. Fresh approval applies current eligibility and capacity.
- **Corrections** — Leader, roster, required answers, confirmed duplicate and reopened match changes can reset approval and release places. Financial changes reset verification. Harmless optional edits retain existing decisions. A pending Google edit blocks new approval or promotion without releasing a reservation. Accepting applies effective-change rules. Rejecting preserves the prior effective snapshot and observation identity. Check the history after changes. Identity warnings, import warnings, pending corrections and decision states are separate.

## Automated and isolated checks

Run from the repository root with Node 24.

```sh
node --test tests/registration-sync.test.mjs tests/registration-records.test.mjs tests/registration-decisions.test.mjs
npm run typecheck
npm run lint
npm run build
npm run dev
```

The Node tests exercise action availability, confirmation requirements, capacity boundaries, display and source contracts. They cannot prove SQL execution or locking.

**Disposable local database only. Never use production or a copy containing real data.** Install through 014, configure one synthetic Owner through the test project's existing setup, sign in with that test Google identity and leave the session active. The database must contain no events or registrations. In a dedicated migration-owner SQL session run `set udvab.test_environment = 'disposable';` followed in the same session by `supabase/manual/test_registration_decisions.sql`. This separate script constructs local request claims from that synthetic session, uses the real RPCs, raises on unexpected results and finishes with ROLLBACK. On error issue ROLLBACK and disconnect. Expected result is successful DO blocks, no exceptions and zero persisted fixtures. It exercises real SQL transitions under simulated request claims. Test authenticated API grants separately.

### Concurrent sessions

Use a separate isolated staging project with dummy data. Open two independently authenticated organizer sessions with view_records and decide. Use an event with one remaining unit and two eligible individual entries. Load both workspaces before acting. Confirm both approvals concurrently. Expect one allocation, one conflict and unchanged capacity after a retry with the obsolete version. Refresh and approve the other entry into the queue. Repeat against the same queue head, a payment reversal versus verification, a correction versus approval and a withdrawal versus promotion. With two SQL clients authorized in the disposable harness, hold the first RPC transaction open before COMMIT. The second request with the old token should wait, then report 40001. A rolled-back first request must leave the second free to proceed if its snapshot is still current. Verify one history transition per committed action. Repeat after revoking an assignment and expect 42501 or denied access. Do not run races against production.

## Essential browser checks

1. On the staging Robo Race Lab event inspect counters, missing data, contact matches and unproven identity. Resolve genuine blockers on dummy entries. Confirm search stays out of URLs, comparison labels work on mobile, and cancellation leaves data untouched.
2. Verify view-only, decide-only, payment-only and combined grants on direct routes and RPCs. Check reference redaction and revoked assignments.
3. Approve with explicit acknowledgement. Compare approved and allocated counts. Test an oversized first team, capacity reduction, withdrawal, promotion and reinstatement.
4. With synthetic paid entries, check expected amount, reused references, reversal and history. Sync a changed dummy response and compare rejection with acceptance. Check corrections survive unchanged sync.

Large events need profiling. The workspace returns 10 entries at a time but calculates current eligibility and a consistency token across the event. Concurrent changes may require refreshing unrelated rows in the same event. Participant actions, notifications, financial settlement and automated polling remain outside this phase.
