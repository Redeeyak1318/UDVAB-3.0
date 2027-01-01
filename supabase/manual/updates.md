# Phase 05 · Updates rollout

## Installation

1. Confirm migrations 001–008 are installed. Review and apply only [009_schedule_announcement_drafts.sql](../migrations/009_schedule_announcement_drafts.sql) once as the same trusted migration owner. Try a disposable project first. Keep udvab_private outside the exposed API schemas. Do not repeat bootstrap. The migration is transactional and does not backfill notices.
2. Confirm the private announcement-images bucket uses the limits below and that the server has the existing event poster Storage configuration. No new secrets, public buckets or workers are required.
3. Run [verification.sql](verification.sql), [verify_schedule.sql](verify_schedule.sql) and [verify_updates.sql](verify_updates.sql) manually. Review all result sets. Investigate failures before rollout. Catalogue checks cannot establish runtime permissions or UI behaviour.
4. Run `npm run typecheck`, `npm run lint` and `npm run build` locally. Use `npm run dev` for manual browser checks.

## Architecture

The only announcement content store is public.announcements. Updates to events and schedule_activities run an AFTER UPDATE trigger in the source transaction. It checks active Google membership, public visibility of both OLD and NEW at the statement timestamp and genuine changes to start, end, venue or schedule override. It uses the normal announcement stamp and audit triggers. Maintenance writes without an organizer session do not generate notices.

The private schedule_origins table stores the original schedule, source version, generated notice stamp and stale flag. Source row writes serialize generation. A partial unique index allows one current origin per source. The generator locks the candidate draft and compares its exact stamp. A changed stamp, including a manual priority adjustment, protects the notice from replacement. A later change marks its provenance stale and can create another draft. A full revert archives an untouched draft. No published announcement is rewritten. The editor requires acknowledgment of a stale draft before release. Confirm this also works in an older tab where the notice text itself has not changed.

Only authenticated clients can execute update_origins(). Its fixed-path definer reads the private mapping for active members only. The API returns no baseline schedule. The standalone relationship remains on duplicated announcements even though copies have no automatic provenance. Clients cannot update the activity key. Anonymous RLS checks both linked publications before exposing a notice. Authenticated management reads use the existing staff policy. Public pages and image lookups use a separate anonymous client even for signed-in organizers.

Protected image delivery looks up the path by announcement UUID before reading the fixed private bucket. Uploads are decoded and re-encoded with fresh keys. Duplicate images receive independent keys. Failed or superseded uploads are removed only when the outcome is clear and no references remain. After an ambiguous network failure check the saved record and Storage references before any manual cleanup. Previously downloaded bytes cannot be recalled.

## Access and editing

- [ ] In separate Owner and Administrator sessions open /manage/dashboard/updates, /new, /[id]/edit and /[id]/preview. Check sidebar, Publish Update, recent notices, anonymous published count and automatic review count. Only the Owner sees recent audit activity. Verify attribution on draft creation, changes, publication and archive.
- [ ] Try a visitor, an unrelated Google account and a revoked administrator. Exercise private routes, direct submissions, private images, Storage writes and origin lookup. Expect denial or no privileged data even from a tab opened before revocation. A privileged SQL Editor session cannot substitute for an anonymous browser.
- [ ] Save a title-only draft without a file. Check automatic slug generation, duplicate slug errors, retained input after errors, leave warnings, unsaved preview, escaped HTML, paragraphs and separate bullet and numbered lists. Save competing edits in two tabs. The older version must be rejected.
- [ ] Upload valid JPEG, PNG and WebP files. Replace, discard, remove, save without selecting a file and duplicate. Confirm independent copies and preserved original images. Reject selected empty files, spoofed formats, truncated or animated images, over 5 MB, under 64 or over 8192 pixels per side and over 24 MP. Force a conflict after upload and check cleanup.
- [ ] Exercise draft, schedule, publish, unpublish, archive, restore, expiry, pinning and urgency independently. Test IST noon and midnight. Check private preview versus effective visibility, search by related event, combined filters, sorting, pagination and refresh. Duplication clears priority, timing and automatic provenance.
- [ ] Results require an event. Registration notices must reject external overrides. Try invalid schemes, credentials and malformed links. Verify eligible forms only through the protected redirect. Recheck closed, full, overdue, cancelled, postponed and completed events. Hide and restore linked events and check notices and images follow them.

## Transactional schedule drafts

- [ ] Edit a public event through Events and then Schedule. Repeat with a public standalone activity. Change date, start, end and venue individually. Review Draft should open the right private schedule notice with original and latest IST details and no priority, release or expiry.
- [ ] Try cancellation, postponement with unchanged time, rescheduling and reinstatement. Check the later-details message and absence of invented dates. A complete revert of an untouched draft archives it. Partial reversals preserve the outstanding differences.
- [ ] Repeat edits, duplicate requests and parallel saves. Expect one current untouched draft per source. Edit the generated draft manually and reschedule. Original text must survive with a stale warning and a new draft. Publish or dismiss and change the source again. Historical announcements must remain intact.
- [ ] Check creation, no-op, flag-only, publication-only, poster, registration and description changes, plus private, archived, expired and unreleased sources. Expect no new draft. Withdraw a linked standalone activity and check notices, duplicates, metadata and images disappear. Recheck after restoration.

### Visibility changes on both events and standalone activities

- [ ] Starting with a public source, change its venue or time in the same save as each withdrawal. Try draft, archived, an already elapsed expiry with a valid earlier release, and a future scheduled release. Use an authenticated organizer API request if the editor cannot submit a combination. Expect no new announcement or Review Draft link.
- [ ] Repeat with an untouched automatic draft, a manually edited draft and a published notice. Also withdraw without changing the schedule. The current origin becomes stale. Confirm draft text, publication state and timestamps remain unchanged, with no announcement write in the audit history. Linked public content must disappear.
- [ ] Republish while changing the schedule. Expect no draft for this private-to-public edit. The next public-to-public change must start a fresh draft from the republished schedule. Repeat after a timed expiry and after a scheduled release becomes due. Check consolidation and full reversal within the new public period.

## Public regression

- [ ] Check /, /updates, /updates/[slug] and /api/updates/[id]/image anonymously and while signed in. Check zero, one and multiple notices, pinned order, urgency, empty categories, unmatched searches, sharing, load more, related links, direct reload and temporary failures. Unknown and private slugs must show the unavailable page with no private metadata. Check Open Graph URLs against the configured public origin.
- [ ] Leave tabs open across release and expiry. Check updates within 60 seconds and on tab return. Check 404 and private no-store headers after withdrawal. Verify eligible form redirects recheck availability on click.
- [ ] Exercise keyboard, Escape, visible focus, reduced motion, zoom, 360/390/768/1440 px layouts, menu placement and the browser console for hydration errors. Confirm the homepage walkthrough, Events and Schedule still work.
- [ ] Check that no sample notices or mock related events appear during an outage. Registration still uses services/events.ts, mocks/events.ts and the registration preview. Static registration copy remains in mocks/home.ts. The announcement and schedule preview fixtures are disconnected.
