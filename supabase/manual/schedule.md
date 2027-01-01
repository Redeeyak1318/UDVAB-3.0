# Phase 04 schedule rollout

## Database and deployment

1. Review migrations 001–007 and confirm they have already been applied. In a development Supabase project apply only migrations/008_schedule_activities.sql as the trusted migration role. Do this before enabling this version of the app, including the full event editor. Never rerun owner bootstrap. No data copy, bucket, email, cron or configuration change is needed.
2. Run manual/verification.sql and manual/verify_schedule.sql separately in the SQL Editor. Expect no structural failures, eight application tables, enabled RLS, both activity policies, the two activity indexes and enabled stamp and audit triggers. Review the reported constraints and policy definitions. Confirm staff have no DELETE grant for activities. The general script also checks column grants, private functions, existing buckets, ownership and Supabase Auth prerequisites.
3. The override check returns SKIP when no matching rows exist. A PASS may include records already ineligible for other reasons. These checks cannot prove runtime access. Use separate test sessions with the publishable key and normal SSR authentication. Do not use SQL Editor visibility as a substitute for anonymous RLS. Confirm denied writes leave no audit entries or modified records.

## Data contract

Linked items use events directly. The focused editor writes starts_at, ends_at, venue, schedule_override and schedule_changed with the original updated_at as a write precondition. All other event fields stay with Events. Standalone entries use schedule_activities, a free-text type and no event, form or media relationship. The private invoker trigger stamps the current user and clock. The original record_change trigger records attribution and allowed state changes. Existing owner audit policies stay in force.

The dashboard separates publication from time. Total scheduled includes complete timings and venues across publication states. In-progress private records are distinct from public Happening now. The public schedule and homepage merge anonymous reads in chronological order and group by the start date in Asia/Kolkata. Activities use a separate ID prefix for bookmarks, calendar files and anchors. Future releases appear on the next visible refresh, normally within 55 seconds. Known expiry and registration windows can trigger earlier updates. Standalone query failures leave featured cards available and show a schedule failure.

The application withholds registration actions and rechecks the current override before requesting registration_form. Migration 008 replaces registration_form(event_id uuid) in place. Cancelled and postponed events return NULL even when explicitly open. Restoring the normal schedule re-applies all standard eligibility checks. Rescheduling never rewrites that configuration. Previously opened forms and downloaded calendars cannot be recalled.

Schedule edits and timing changes in the full event editor evaluate venue overlaps on the server. Confirmation resubmits and checks the current list again. These warnings do not reserve a venue or serialize concurrent writes to separate records. Duplicating an activity creates a private draft. The dashboard does not permanently delete activities.

The old /schedule?preview=1 fixture switch has been removed. The unused schedule preview fixture is retained for reference. The registration directory, related Update pages and development-only notice samples still depend on shared mock event data. The registration preview remains available to its existing consumer.

## Registration RPC regression checks

- [ ] In staging use a visible future event with a valid test responder link, normal schedule and explicit open registration without a deadline. Call registration_form directly as anonymous and authenticated users. Confirm a non-null result without logging the link.
- [ ] Change only the schedule override to postponed, then cancelled. Repeat both direct calls after each change and expect NULL. Verify an active organizer can still retrieve the unchanged link with editor_form and anonymous callers cannot execute it.
- [ ] Restore normal status and expect the link again. Repeat with automatic registration during a valid window. Check that before opening, at deadline, after event completion, after expiry and while unpublished the RPC returns NULL. Include a postponed event with a past end time.

## Manual acceptance

Use authorized test records and a development Google Form. Avoid real participant data.

- [ ] As Owner and as active Administrator open Schedule from the sidebar and quick action. Test expanded, compact and mobile navigation. Confirm private preview, linked preview and full editor links.
- [ ] As signed-out, unrelated and revoked accounts, verify dashboard denial and rejection of new writes, including an already-open editor. Verify private rows and conflict details never reach public pages. Check attempts to change attribution or delete activities are denied.
- [ ] Add a custom activity type, description and venue. Save a draft, edit, preview and duplicate it. Verify distinct IDs and private copies. Publish, unpublish, schedule, expire, archive and restore. Verify a draft with missing times cannot be published. Check inactive content never counts as publicly happening now.
- [ ] Use 12 AM, 12 PM, an overnight range, invalid minutes, partial times, reversed and equal endpoints, and a release after expiry. Confirm existing seconds survive untouched fields. Cancel a dirty dialog via Escape and decline discarding. Check saving twice is prevented.
- [ ] Move an event from the unscheduled section, then reschedule it. Check Events, schedule, homepage, preview and the detail page. Compare the original event ID, publication, poster, description, fees, registration settings and deadlines. Confirm opening or deadline at or after the new start prompts a warning.
- [ ] Overlap an event and an activity in the same venue using different case and repeated spaces. Try activity/activity and event/event. Verify title, venue and both dates and times, including a cross-midnight conflict. Decline and confirm separately. Change another conflicting record during confirmation and verify new warnings. Exclude the edited row, adjacent slots, other venues, cancelled, postponed and archived records.
- [ ] Open Events and Schedule on the same event. Save one then try the stale editor. Repeat in reverse order and with two activity editors. Expect a conflict and preservation of the winning edit. Check Owner audit history for a single change per successful write, correct actor and no form URLs. An Administrator must not see audit history.
- [ ] Test multiple days, concurrent live sessions, IST midnight, current marker, Upcoming, Live Now and Completed transitions. Try all filters, search, refresh, compact list, missing dates and no matches. Check postponed, cancelled, changed and restored statuses. Verify timed publication and expiry without writes.
- [ ] Compare Incognito, Owner and Administrator public pages, including page source and network responses. Check a future scheduled entry, a released scheduled entry and private records. Confirm no privileged details. Verify every public entry appears once in its timeline and only featured public events appear as homepage cards. Activities must never appear in /events.
- [ ] Verify event bookmarks, activity bookmarks, Add to Calendar, poster fallback, details, shareable links, homepage timeline anchors and an eligible registration redirect. Close registration after loading and retry. No registration actions for standalone, postponed or cancelled items.
- [ ] Test zero entries, activity query failure, retry, returning from a hidden tab, mobile widths 360/390/768, desktop 1440, zoom, keyboard/focus return, reduced motion and long text. Check browser console for hydration errors. Verify the hero handoff and sticky navigation.
