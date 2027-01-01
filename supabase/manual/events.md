# Phase 03 event management checks

Use a disposable development project with migrations 001–007 and test accounts. Keep the event-posters bucket private with the existing 5 MiB limit and JPEG, PNG and WebP allowlist. Use test artwork and an approved test Google Form. For the connected public Events pages, also follow [the public checks](public-events.md).

## Access

- [ ] As Owner and separately as active Administrator, open Events and Create Event from the dashboard. Open edit, preview and the private poster in each session.
- [ ] As a signed-out visitor and an unapproved user, try the same URLs. Confirm no event or poster data is returned.
- [ ] Revoke a test Administrator with an editor open. Try saving, duplicating and requesting the poster again. Confirm no write succeeds and protected requests are denied. Leave the Owner untouched.

## Authoring and media

- [ ] Save a minimal draft, reopen it, change its slug, add descriptions, team limits, coordinator details and reordered rules and prizes. Verify IST times survive saving. Check that HTML-like text displays literally.
- [ ] Preview unsaved changes, close the preview, attempt navigation and cancel. Verify the inputs remain. Try an existing slug and invalid team limits. Confirm actionable errors and no lost edits.
- [ ] Upload JPEG, PNG and WebP posters. Verify private preview, replacement and removal. Reject oversized, truncated, mislabeled and unsupported files. Simulate a failed upload and confirm the saved poster remains.
- [ ] Duplicate a published event. Confirm a distinct draft, independent poster, unique slug, cleared publication dates and form link, disabled featured flag and closed registration. Remove its poster and recheck the original.
- [ ] Edit one event in two sessions. Save the first and submit stale changes from the second. Verify a conflict and preservation of the first save. Check failed writes for orphaned uploads. Review references before removing unused files manually.

## Lifecycle and reporting

- [ ] Check invalid form hosts, open registration without a form, reversed registration windows, optional deadline, automatic availability and manual closure. Check the list and preview responses for private URL leakage.
- [ ] Publish, unpublish, archive and restore. Verify each confirmation, resulting status, summary counts and dashboard refresh. Verify upcoming events and Owner activity. Confirm audit attribution once per write and no Administrator access to full history.
- [ ] Schedule a release and expiry a few minutes apart. Refresh before, during and after the window. Check effective visibility against anonymous Supabase reads of permitted fields. The stored scheduled status can remain unchanged. Confirm expired forms are unavailable.
- [ ] With more than ten records, combine search and filters, sort, change pages, refresh and clear filters. Check empty results and recovery after a network failure.
- [ ] Check phone, tablet and desktop widths, keyboard controls, focus return, error messages, zoom and reduced motion. Test a near-limit upload on the deployment host as well as locally.
