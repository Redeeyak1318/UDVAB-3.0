# UDVAB 3.0 registration architecture

This is the authoritative registration roadmap. Phase 06A controls public registration eligibility and Google Forms redirects. Phase 06B.1 adds a private schema, configurable policies and Owner-managed grants. Phase 06B.2A adds [Owner-only Google Forms authorization](../supabase/manual/google-forms-connection.md). The standalone local launcher stores the grant in server configuration. The dashboard checks Google UserInfo and scopes without reading forms or participant data. Event-specific permissions never grant connection access. The remaining decisions describe future work.

## Approved decisions

1. **Form ownership.** Use a separate Google Form per event, preferably owned by the dedicated UDVAB Google account. Preserve old source identities when a form is replaced.
2. **Verified identity.** Use verified Google respondent email from a trusted source with verified collection enabled. A typed email, phone, name or URL visit proves neither identity nor submission. Imports can precede account creation. Later link a verified Google session to an eligible identity and store the stable account UUID. Never auto-link an ambiguous match.
3. **Teams.** A leader submits once. Other members receive invitations and individually confirm. Only the leader initiates team-wide changes and withdrawals. Members can request removal. A pending invitation does not establish membership.
4. **Payment.** Events may be free, use manually verified UPI, collect at the venue or use an external payment link. The existing event fee and basis stay authoritative. An unconfirmed fee stays unconfirmed. No collection or verification takes place in 06B.1.
5. **Approval.** Support automatic approval, manual review and approval after payment verification. Approval and payment have independent state.
6. **Capacity.** Allow unlimited or positive capacity in participants or teams. Finite limits can use a waitlist with automatic or manual promotion. Mixed formats use participant units until a common team-equivalence rule is approved.
7. **Duplicates.** Default to one registration per participant per event. Explicitly opt into multiple entries. Flag overlapping team memberships. Separate retry deduplication from participant-level review. Unresolved duplicates must never silently reserve capacity.
8. **Changes.** Configure modification and withdrawal permissions and independent IST deadlines. Support correction and team replacement requests with organizer oversight. Replacement review defaults on for eligible teams. Missing deadlines mean no policy-specific cutoff.
9. **Notifications.** Plan dashboard notices and configurable email, delivery history, deduplicated jobs and bounded retries. Keep message contents out of general audit logs.
10. **Passes.** Issue unique registration IDs and opaque QR passes only for confirmed registrations. Verify current eligibility and prevent duplicate check-ins atomically. Defer PDF passes and individual member codes.
11. **Delegation.** An active Owner manages grants. Each capability independently covers no events, a shared assigned-event list or all current and future events. Access to one operation implies no other operation. Attendance will use a minimal check-in projection.
12. **Synchronization.** Support automatic and manual sync, historical imports, response edits, retry handling and logs. Verify the configured form and response with a trusted provider read. Treat an Apps Script signal only as a prompt to reconcile. Uniqueness on form connection and response ID makes repeated imports identifiable. Compare source revisions before applying updates and reconcile missed edits with overlapping checkpoints.
13. **Exports.** Offer scoped CSV and Excel exports with selected columns and filters, attendance reports and certificate-ready lists. Audit the actor, scope and export selections without logging participant rows.
14. **Template.** Recommend a form with verified Google collection, participant name, participation format, institution and team information as applicable. Configure stable question-ID mappings. Validate required fields before import and after template changes. Never map typed answers into trusted identity fields.
15. **Privacy.** Configure retention and separate payment retention, support anonymization and deletion requests, and retain only anonymous statistics where appropriate. Plan cleanup in Forms, linked Sheets, Drive, exported files, logs and backups. External IDs and timestamps can still identify respondents. Clearing an email alone is insufficient.

## Delivery sequence

| Phase | Deliverable | State |
| --- | --- | --- |
| 06B.1 | Database foundation, registration policies and organizer permissions | Implemented in source, requires 010 and runtime verification |
| 06B.2A | Google Forms OAuth and connection testing | Implemented in source, pending manual authorization |
| Later 06B.2 | Mapping and synchronization | Planned |
| 06B.3 | Participant records, teams and duplicates | Planned |
| 06B.4 | Payments, approvals, capacity and waitlists | Planned |
| 06B.5 | Notifications and exports | Planned |
| 06B.6 | Registration IDs, QR passes and attendance | Planned |
| 06B.7 | Retention, privacy and integration | Planned |
| 07 | Participant authentication and dashboard | Planned |

## Foundation contract

Existing public.events fields remain the sole source for the responder link, registration window, fee and basis, participation format, team size, instructions, registration requirement and override. The public registration_form RPC remains the click-time authority. Policy absence never changes eligibility. Never interpret event counts as participant totals.

Migration 010 adds nine private relations. registration_settings stores policy choices. registration_permissions and registration_assignments represent the current administrative term. registration_forms and registration_fields identify sources and mappings. registrations separates receipt timestamps, approval or rejection, payment verification, allocation or waitlisting, withdrawal, correction and duplicate review. registration_members allows verified identities without an account and distinguishes pending, confirmed and removed states. registration_history and registration_sync_runs reserve structured history and operational metadata. No client reads or writes any of these tables directly.

A policy is compatible only while its payment method and team configuration agree with the current event. The policy reader reports conflicts without changing either row. Future processors must recheck compatibility at execution time and fail closed for absent, pending or incompatible settings. Before enabling a reserved capability, review existing grants with the Owner, enforce the specific capability against the event derived from the protected record and return only necessary columns. Untrusted IDs never establish scope.

Defer invitation tokens and delivery, participant profiles, provider cursors and raw answer handling, financial evidence, allocation and promotion transactions, notification queues, export artifacts, passes, attendance and deletion workflows to their respective phases. Do not store secrets, raw submissions or payment evidence in metadata or general audit logs. See [installation and runtime checks](../supabase/manual/registration-foundation.md).
