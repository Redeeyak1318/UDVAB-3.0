# Phase 06A · Registration management

## Deployment and boundaries

Use the existing installation through migration 009. There is no 010, new bucket, Google API scope, worker or new environment variable for this phase. Keep the existing Supabase, organizer auth and private poster configuration. No participant responses, click counters, approvals or payment state are stored.

- /manage/dashboard/registrations lists all events for setup. Its six metrics count currently public events, grouped by effective registration state. Closed includes full and cancelled events. Postponed events are blocked. The directory can include more rows than the public total because private events remain editable.
- /manage/dashboard/registrations/[id]/edit uses the same registration controls and validation as the event editor. Only an active Owner or Administrator can load or change settings. editor_form returns the existing responder URL to an authorized editor. Never include this link in public descriptions, instructions or links.
- The server writes only an explicit set of participation and registration fields on public.events. Quick actions write only registration_status_override. Updates compare the original updated_at in the write predicate. Existing RLS, attribution, stamp and audit triggers remain in force. Migration 009 compares actual schedule fields so these changes do not create announcement drafts.
- /register uses the anonymous event catalogue and protected poster endpoint. The server returns an eligibility flag and no raw form URL. /api/events/[id]/register checks public visibility and registration_form again before redirecting. Once redirected, a visitor can see the Google Forms destination. Configure Forms independently if submissions must stop at a deadline. Check ownership and final destinations of forms.gle links manually.
- Automatic opening requires a valid responder link and both timestamps. Manual open may omit the deadline but still obeys any opening and deadline, publication, event completion and schedule restrictions. Automatic mode clears the override and can leave registration unconfirmed. All display times use Asia/Kolkata.
- Active tabs use the existing server snapshot, boundary timers and approximately 55-second refresh interval. Hidden tabs recheck on return. Events removed from the public snapshot also leave the registration detail dialog.
- The old event service, sample events and registration preview remain disconnected. The homepage uses only static registration instructions from mocks/home.ts. Registration preview parameters no longer select fixtures.

## Manual verification checklist

Use a staging event and an organizer-controlled test form. Do not submit personal information.

- [ ] Run npm run typecheck, npm run lint, npm run build and npm run dev locally. Check browser logs for hydration warnings and React ref errors.
- [ ] Sign in separately as Owner and Administrator. Check sidebar, quick action, directory, direct editor URL, breadcrumbs, active navigation and poster access. Reject signed-out, unauthorized and revoked sessions on page load and save, including a tab opened before revocation.
- [ ] Compare counts with public events and the dashboard overview. Confirm private and future records are editable but excluded from counts. Test search, category and status combinations, empty results, sort order, pagination, refresh, and the action menu near viewport edges.
- [ ] Edit individual and team formats, minimum and maximum team size, instructions, optional fee, free, per-participant and per-team fees. Reject reversed sizes, negative fees, malformed URLs and Google editor links. Check the full event editor still saves and previews the same fields.
- [ ] Test incomplete and reversed windows, midnight, noon, clearing optional values and preserving untouched timestamps. Check manual open without deadline, future opening, closed, full, unconfirmed, registration not required and restoring automatic mode. Confirm missing forms and incomplete automatic settings cannot open.
- [ ] Save competing edits in two tabs, including one through Events. Expect a conflict with the newer data preserved. Confirm no changes to schedule, poster, publication or other event data. Check audit attribution and that no automatic schedule draft was created.
- [ ] Check /register while signed out and as staff. Try ?preview=1. Confirm identical public data and no fixtures, private events, raw form destinations or storage paths in serialized payloads. Test scheduled release, expiry, unpublication, cancellation, postponement and completion.
- [ ] Compare Home, Events, details, Schedule, Updates and Registration. Leave tabs across opening, closing and expiry. Check closing alerts, tab restoration and no deadline alerts for open-ended events. Close or postpone an event before following a previously loaded Register link. Expect denial. Confirm eligible redirects open the correct responder page.
- [ ] Test dynamic categories, status tabs, search, clear, back/forward, shareable event links, modal Escape and focus return, saving and unsaving across tabs, and withdrawal while a modal is open. Test no public records, no matches, broken poster and temporary catalogue failure with Retry.
- [ ] Check 360, 390, 768 and 1440 px, keyboard navigation, visible focus, zoom, reduced motion, long titles, large fees and sidebar stability.

## Historical Phase 06A recommendation

The [approved registration architecture](../../docs/registration-architecture.md) supersedes this recommendation. Use the [Phase 06B.1 installation guide](registration-foundation.md) for migration 010.

Prefer a server-side Google Forms API reader with the minimum response-read permission and an organizer-approved mapping from event to form and question IDs. An Apps Script submission trigger could provide a signed wake-up signal. Validate sender, timestamp and replay protection and independently fetch the response from the approved form before accepting it. Never trust redirect clicks, browser assertions, arbitrary form IDs or a typed email field.

Require verified respondent email collection before linking an account. Keep unverified or ambiguous responses unlinked. For future Google sign-in bind the verified identity to a stable account ID. Treat the submitter as the team contact and obtain separate confirmation before granting teammates access to personal data.

Use a unique form ID and response ID pair for idempotency. Apply only newer revisions, reconcile duplicate signups according to event rules and keep a minimal change history. Backfill historical pages with durable checkpoints, then reconcile periodically with an overlapping window for missed notifications and edits. Plan for withdrawal and deletion.

Collect only necessary fields with notice, retention and deletion controls. Enforce per-participant access and limited organizer permissions. Keep personal data out of public tables, analytics and operational logs. Model approval and payment verification separately if authorized later. A submission alone establishes neither. No synchronization or participant authentication is implemented in Phase 06A.
