# Phase 03B public Events and Phase 03C homepage

## Configuration

For the combined homepage and public schedule, apply migration 008 as described in [the schedule rollout](schedule.md). Use the existing NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY for request-independent anonymous reads. Keep migrations 001–007 and the private event-posters bucket with the existing 5 MiB JPEG, PNG and WebP restrictions.

Configure SUPABASE_STORAGE_SECRET_KEY in the server environment only. Use a Supabase server secret for the same project. It is privileged and must never have a NEXT_PUBLIC_ prefix. The application uses it only for the Storage download after anonymous RLS returns the parent event and its exact object key. Without it the poster endpoint returns 404 and cards show the branded placeholder. Restart the local app after adding configuration.

For canonical and Open Graph URLs configure NEXT_PUBLIC_SITE_URL or, if unset, APP_URL as the production HTTPS origin. Local development does not need a canonical URL.

## Behaviour

- The catalogue and slug route use explicit columns, anonymous RLS and uncached fetches. Metadata and the detail page share a request-local lookup. The client receives eligible registration status and an internal action path. The click handler's server endpoint calls registration_form again before redirecting. No registration links are selected from the table.
- The public poster endpoint takes an event UUID. Its version query only updates image identity after edits. Every request resolves the current path. Images bypass the Next image cache and use private, no-store responses. Already downloaded images and previously opened forms cannot be recalled.
- Visible tabs refresh about every 55 seconds, sooner at known expiry, registration and completion boundaries. Hidden tabs recheck on return. Future releases are discovered through the next anonymous refresh. No unreleased events are serialized.
- The homepage reads public events once, filters featured cards and combines the event timeline with anonymous standalone activities. A single refresh also updates the announcement strip. See [Phase 04](schedule.md). There are no event-derived homepage statistics.
- Remaining event fixtures are used by /register, related events on /updates/[slug] and development sample announcements, including the sample notices displayed on Home. Keep src/services/events.ts, src/mocks/events.ts and the registration preview fixture for these modules. The schedule preview fixture is disconnected. The registration notice from src/mocks/home.ts is static explanatory copy.

## Manual checks

Use a development project, permitted test artwork and an approved test form. Repeat visibility checks as Owner, Administrator and a signed-out Incognito visitor. All three should see identical public content.

- [ ] Publish an event. Verify title, featured flag, date and time in IST, venue, category, description, participation, team limits, fee basis, eligibility, prizes, rules, coordinator and approved public contact. Check that plain text containing markup remains inert.
- [ ] Keep draft, archived, expired and future scheduled events out of results, filters, page source, metadata and detail URLs. Check that their URLs and an invalid slug return the same unavailable page and HTTP 404. Check the poster endpoints too.
- [ ] Leave the catalogue open through a scheduled release. Check the next refresh, then leave a modal and direct detail page open through expiry. Confirm removal, including after switching tabs. Repeat for unpublish and archive.
- [ ] Open a card by keyboard, close with Escape and verify focus. Follow its shareable link, reload, copy to Incognito and use Back and Forward. Check title, description, Open Graph and configured canonical URL.
- [ ] Confirm the poster loads from /api/events/[id]/poster without a signed URL or image optimizer. Test missing, replaced and removed artwork. Re-request the same URL after unpublishing and expect 404. Never expose the Storage secret or a private path in client props.
- [ ] Check opening, deadline, explicit open without deadline, manual closure, capacity, cancellation, completion, optional registration and TBA. Inspect HTML and serialized data for absent form URLs. Close registration after loading the page and before activating Register. Confirm the stale action cannot redirect. Check an eligible redirect using a test form without submitting participant data.
- [ ] Check search, dynamic category counts and changes, Saved, status filters, sorting, grid/list, shared queries, reset and no matches. Verify a removed category has a recovery action.
- [ ] With no visible rows expect Events coming soon. Simulate a database failure and verify Retry. Neither case may display mock events.
- [ ] Check 360, 390, 768 and 1440 px, keyboard, zoom, reduced motion, touch, long names and missing data. Check for hydration warnings and verify the other public modules retain their previous data.

## Phase 03C homepage

- [ ] Compare Home and /events in Incognito and in Owner and Administrator sessions. Only public featured events should appear in the homepage card grid. Check that non-featured public events remain on /events and in the timeline and that hidden events never appear in the homepage response.
- [ ] Check zero, one, two, three, four and eight or more featured events. Check alignment, partial rows, long titles, day selection, category changes and IST times. No duplicate cards or empty carousel controls should appear. With zero rows, use View All Events. Simulate a failed read and use Retry.
- [ ] Leave the tab open across release, registration opening, deadline, completion and expiry. Toggle featured, unpublish and archive from another session. Check that expired cards and open dialogs disappear, the day filter recovers and a returning tab refreshes. Check the browser console for hydration or animation warnings.
- [ ] Save and unsave from Home, the detail modal and /events. Check refresh and a second tab. Try the shareable slug link and a registration whose eligibility changes before activation.
- [ ] Check the hero handoff in both scroll directions, Explore Events, View All, timeline anchors and the full schedule link. Try 360, 390, 768 and 1440 px with keyboard, touch and reduced motion. Check missing posters, lazy loading and undistorted aspect ratios.
- [ ] Confirm one homepage refresh cycle, no repeated event read for the timeline, and no form URLs, organizer credentials or private object keys in page data.
