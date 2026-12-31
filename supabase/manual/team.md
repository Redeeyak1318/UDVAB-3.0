# Team management rollout

## Installation

On a staging copy with migrations 001–006, review and apply only 007_team_invitations.sql with the original migration role. Do not bootstrap again. Run verify_team.sql and the updated verification.sql separately. Check all result sets. These scripts inspect structure and counts only. Confirm the original owner account independently. Keep udvab_private outside exposed API schemas.

007 adds a nullable reinvite_user_id, indexes and a private mail-attempt table. The existing public accept_invitation signature remains unchanged. Its private implementation handles first-time membership or reactivation of the exact inactive admin UUID with matching verified Google email. No existing member row is changed by installation. A trigger cancels stale offers on subsequent revocation. Existing audit triggers record acceptance, revocation and restoration.

- team_directory() restricts the projection to the Owner and existing members. Display names and Google images are optional presentation data. They do not determine permissions.
- my_admin_invitation() is a read-only verified Google lookup for the current account. The generic link never contains a UUID, token or email. An old copy of the link can review a newer invitation to the same account. Acceptance checks the exact reviewed UUID again.
- reinvite_admin(member_id) is Owner-only. The dashboard only sends enabled=false to set_admin_active. The original database Owner's independent restore permission in migration 004 remains unchanged.
- claim_invitation_email(invitation_id) serializes reservations with membership operations. The server uses only the returned recipient and expiry. Every reservation counts, even failed or uncertain delivery attempts. The limits are one per address per 60 seconds, five per address in 24 hours, and 30 overall per hour. Cancelling and recreating an offer does not reset them. No delivery status is stored. Plan retention for private reservation rows older than the 24-hour enforcement window.

## Configuration

Configure APP_URL as the trusted application origin without a path. Use HTTPS in deployment and http://localhost:3000 for local development. Allow the corresponding /auth/callback in Supabase. Localhost links are local to the device opening them. Use a reachable HTTPS deployment for remote recipients.

Gmail uses GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_SENDER_EMAIL only on the server. Authorize the sender or an approved sending alias with offline access and only https://www.googleapis.com/auth/gmail.send. Keep the Gmail credential separate from organizer sign-in. The Google token grant must be send-only. In External / Testing mode refresh credentials may expire after seven days. Reauthorize the sender and replace the refresh token securely if needed. No automatic send retries. Gmail acceptance is not delivery confirmation. A timeout may mean a message was already sent.

## Role and failure checks

Use dedicated staging accounts. Creating or resending invitations with working Gmail credentials sends real email. Use a controlled recipient for delivery checks. For an offline fallback test leave Gmail unconfigured in an isolated staging deployment.

1. Owner opens Team Management and the Invite Admin shortcut. Compare counts with Overview. Check search, tabs, mobile layout, keyboard focus and Escape. No action may revoke the Owner.
2. Check invalid addresses, current Owner, duplicate, existing member and revoked member cases. Confirm creation grants no access. Check the pending record and expiry after a failed send. Copy the link, retry after the cooldown and try simultaneous resends from separate tabs. Confirm one pending row and no duplicate audit records.
3. Open the generic link signed out. Sign in as an unrelated Google user, then switch to the invited user. Only the matching user can review. Close without accepting and verify no membership. Try cancellation, expiry, replay and replacement between review and acceptance.
4. Explicitly accept with the matching account. Confirm the dashboard opens. As Admin, check direct navigation to Team, server actions and Owner RPCs are denied. The invitee lookup must not return anyone else's invitation.
5. Revoke a staging admin and try a new protected request in their existing session. Verify denial, retained history, updated counts and audit activity. Reinvite, accept and verify the original membership UUID and creation date remain intact. Do not change the Owner.
