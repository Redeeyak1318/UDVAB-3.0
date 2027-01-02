# Registration forms · Phase 06B.2B

These checks cover the mapping phase. With the current general verifier follow [012 setup and acceptance](registration-sync.md) after 011. Only explicitly initiated synchronization reads responses. Mapping alone never imports them.

## Install and recover

1. Start from a verified installation through 010. Back up the database and rehearse on a separate project. Review existing global and assigned manage_forms grants before enabling this capability. Check that Supabase Vault is available under vault, pgcrypto provides extensions.hmac(bytea,bytea,text), and only trusted roles can read decrypted secrets. Keep both vault and udvab_private outside the exposed Data API schemas.
2. Generate 32 cryptographically random bytes in a trusted secret manager, encoded as exactly 64 lowercase hex characters. Store the identical **text** in Supabase Vault via its private dashboard as **udvab_form_signing_key** and in the Next server environment as **GOOGLE_FORMS_SIGNING_KEY**. Use a unique value per project. Both sides use the UTF-8 bytes of the 64-character lowercase hex text directly as the HMAC key. Do not decode it to binary. Never enter it in SQL history, public configuration, a browser form in UDVAB, or source control. Do not reuse an OAuth credential or a service key. Check roles with access to other Vault RPCs too.
3. Apply **migrations/011_registration_form_mapping.sql** once as the same trusted migration owner. It expects the existing foundation and uses one transaction. No bootstrap or reauthorization is needed for the existing verified OAuth grant.
4. Run **manual/verification.sql**, **manual/verify_team.sql**, **manual/verify_schedule.sql**, **manual/verify_updates.sql**, **manual/verify_registration_foundation.sql**, then **manual/verify_registration_forms.sql** separately. Inspect each result set. Require zero unexpected failures. No check reads secret contents. A catalogue PASS cannot prove the keys match or prove runtime RLS and concurrency behavior.
5. Restart the app with the server key. Run npm run typecheck, npm run lint and npm run build locally. Use npm run dev for browser checks. Complete an approval on the test project to verify the signature path. Review Owner-only activity and private access before enabling other organizers.

If installation aborts, roll back the failed transaction and check prerequisites before reapplying. If already committed, preserve all source IDs and versions. Disable mapping writes by removing the server signing key and restarting workers, then investigate and use a forward correction. Do not drop tables or rerun migrations. For rotation pause writes, replace both copies, restart all workers and verify with a fresh page. Old signed envelopes stop working. Allow for clock drift when diagnosing a rejected save. The write envelope expires in 60 seconds.

## Operator workflow

Create a disposable **Robo Race Lab** team event with minimum 2 and maximum 4, zero fee and a saved free policy. Keep registration closed. Use a separate dummy Google Form with no real respondents. Create it manually under the dedicated account or share editor access with udvab.ieeedu@gmail.com. Review responder restrictions independently.

In Google Forms choose Settings → Responses → Collect email addresses → Verified. Add required short-text questions **Team Name**, **Leader Full Name**, **Member 1 Name** and optional **Member 2 Name**, **Member 3 Name**, **Phone Number**. Try an optional dropdown **Department** with Robotics and Electronics choices and an extra optional paragraph. Avoid branching. Publish when ready. No submissions are needed.

From Registrations → event menu → Form mapping, paste the address from the editing tab ending in /edit. Inspect, review and approve. A previously archived ID for this event restores its existing identity. Select suggestions manually. Choose to collect member details now or later. Mark every unused item Ignore. Review warnings and compare the exact responder URLs before activating. A draft can be saved at any point after approval. Confirming a mapping can update an active version. Only activation can replace the active connection or URL. To disconnect, archive the connection. Close public registration separately if necessary.

**Readiness** describes the last successful structure and configuration check. Google may enforce sign-in, audience or sharing restrictions. Forms metadata does not prove anyone can submit or that responses can be read. Check the real responder experience separately. A blocked or temporarily unavailable check keeps the previous connection and public link. Restore sharing for denied access, check the form still exists on a missing-form result, retry transient errors later and ask the Owner to test OAuth for authorization failures. Resolve policy conflicts in Registration policy. A stale edit must be compared with a fresh tab before resubmission.

## Browser and authorization checklist

Use separate Owner, assigned Admin, unassigned Admin and signed-out profiles on a disposable project. Use synthetic form definitions only.

1. Owner opens the connection page, verifies the grant, inspects a form and explicitly approves it. Confirm no activation on approval.
2. Inspect a dedicated-account form and a shared form by ID and by editor URL. Compare titles, question count, options, required flags and official URL.
3. Reject responder /d/e/ URLs, forms.gle, credentials, foreign hosts, embedded paths, malformed IDs and non-HTTPS links without following them.
4. Test an unshared and deleted dummy form. Review access/permission messages. Restore sharing and retry.
5. Disable collection or select responder input. Confirm a typed email cannot satisfy verification. Restore Verified and refresh.
6. Check normalized name, phone, institution and numbered suggestions. Ambiguous questions remain unmapped.
7. Override a suggestion. Check duplicate destinations, optional custom fields, unsupported grids, explicit ignores and file warnings.
8. Omit full name, make it optional, use an incompatible type and add branching in turn. Confirmation must fail.
9. Test 2–4 now. Require team name, leader and member 1. Verify manually entered member emails are unverified. Later mode needs no member mappings. Map member 1 and 3 without 2 and check the gap is rejected. Try member contact fields without that member’s name. Increase the minimum to 3 and verify member 2’s name must be required.
10. Map optional members 2 and 3. Reject required extra slots. Verify member 4 cannot be selected. Change team bounds and check review status. Switch from now to later, first cancel and then confirm. Verify only member assignments clear, including their required flags. Repeat after shrinking the maximum and changing to individual participation. Preserve unrelated unsaved edits and remap or ignore the cleared questions.
11. Save incomplete work, reload and resume. Save while the cleared questions are still unmapped. On an active source verify the last confirmed version is unchanged.
   - Change member mode, required flags and assignments. Cancel Discard changes, then confirm. Check the last saved draft returns, including mode and flags. Repeat with only a confirmed version and with neither saved state. Verify the brief confirmation, clean indicator, selected form, scroll position, search and filters.
   - With a different saved draft, use More actions → Restore confirmed mapping. Cancel once, then confirm. Check reordered questions by ID, removed questions, new unmapped items and incompatible assignments in Problems. Discard to recover the draft. The restore option should be absent without a confirmed version.
   - Cancel and confirm Clear all mappings. Verify all selections, ignores and configurable required flags clear while member mode and suggestions remain. Check that only an explicit save persists changes.
   - Confirm these actions send no mutation requests. Check keyboard, Escape, mobile widths, archived forms and pending operations. Save in another tab and ensure a stale local restore or clear cannot overwrite the newer revision.
12. Activate a compatible approved source. Check the version, IST times, readiness and activity. Verify no response import.
13. Test missing, shortened and different URLs. Activation must require explicit consent. Try an automatic window with no link and check the closed-override safeguard.
14. Approve the exact replacement. Test both event editors and direct event updates against the active URL lock. Unrelated edits still work.
15. Check registration windows, manual closure, required status, publication, expiry, completion, cancellation and postponement via the public redirect.
16. Reorder questions and correct punctuation. Refresh and check stable IDs and previous confirmation.
17. Delete a mapped item and recreate its title. Refresh and confirm the new ID remains unmapped.
18. Change type, title meaning, choices, required flags, email collection and policy. Review differences. Change Google structure just before activation and require a fresh review.
19. Confirm a second mapping. Inspect both versions and the activity summary. Check logs contain no question text or private URLs.
20. Approve a replacement. Fail activation first and verify the old connection still works. Then activate, verify archival, restore the old ID and reject reassignment to another event.
21. Archive the active source. Confirm the public URL and window stay intact. Reapprove the same form and review its existing versions.
22. Race two edits, a policy save, an event edit and source replacement in separate tabs. Verify stale saves fail and local edits remain available for comparison. With a local debugger pause immediately before the post-write read in persist. Commit another organizer change in a fresh tab, then resume. Repeat for refresh, failed confirmation, provider failure recording and successful save. The first tab must report conflict, retain local edits and refuse further writes until reconciliation. Never inspect or record signing or OAuth secrets.
23. Grant assigned manage_forms for event A only. Check refresh, draft and confirmation on approved A. Deny event B, OAuth, inspection, approval, activation, replacement and archive.
24. Remove the grant. Check direct URLs, actions and workspace RPCs. Test fabricated signatures and direct private table access. Verify anonymous denial.
25. Revoke an Admin while editing. Check the next read and mutation are denied and reactivation has no inherited permission.
26. Change connection UUID, event UUID, supplied form ID and validation data. Reject out-of-scope access. Verify delegated requests only use stored IDs.
27. Simulate a provider outage or quota error on a test server. Keep the previous successful timestamp, change attempted time and suspend readiness. Retry after recovery. On a published dummy form stop accepting responses and refresh. Verify the directory and mapping page clearly report closure while mapping readiness remains intact. Reopen and refresh. Check missing acceptance and publication indicators display as unverified when unavailable. Confirm the protected public URL and registration settings stay unchanged.
28. Retest Owner-only OAuth connection and rotation controls. No new scopes should appear.
29. Regression-check existing Gmail invitation controls using the established safe test workflow. Never use a real recipient for this checklist.
30. Smoke-test homepage, events, schedule, notices, registration directory and protected redirect. Editor URLs must stay private.
31. Test keyboard, zoom and mobile widths, long labels, question search, filters, pagination, pending states, navigation warnings and cancellation.
32. Verify outbound Google requests contain only OAuth, identity and form metadata calls. No responses endpoint, Drive, Sheets, participant records, sync runs or imports.

See [Forms resource](https://developers.google.com/workspace/forms/api/reference/rest/v1/forms) and [OAuth setup](google-forms-connection.md).
