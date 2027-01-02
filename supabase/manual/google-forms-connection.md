# Google Forms connection · Phase 06B.2A

For event linking after authorization see [Phase 06B.2B](registration-forms.md). It uses the same grant for read-only metadata. Its separate server signing key authorizes database writes only.

Only the active Owner manages the connection under Registrations → Google Forms connection. The existing organizer login and Gmail sender are independent. No migration, form ID, response import or participant access is needed.

For authorized response retrieval using the same grant see [manual registration synchronization](registration-sync.md). OAuth setup and connection checks never retrieve submissions.

## Google Cloud and local configuration

Use the separate **UDVAB 3.0 Forms Service** Web application client in **UDVAB 3 Auth**. Keep Forms API enabled. Register exactly `http://localhost:3000/api/google/forms/callback`. Configure the consent screen and, for External / Testing, add **udvab.ieeedu@gmail.com** as a test user. Allow only these scopes for this grant.

- `openid`
- `email`
- `https://www.googleapis.com/auth/forms.body.readonly`
- `https://www.googleapis.com/auth/forms.responses.readonly`

Keep these server settings in the root private `.env.local` alongside existing Supabase configuration.

- `GOOGLE_FORMS_CLIENT_ID`
- `GOOGLE_FORMS_CLIENT_SECRET`
- `GOOGLE_FORMS_REDIRECT_URI` matching the registered callback
- `GOOGLE_FORMS_REFRESH_TOKEN=` on its own line, initially empty, without comments or export

Use UTF-8, one definition per key and no shell overrides. Never prefix these names with NEXT_PUBLIC. Use a private local directory with restricted inherited Windows permissions or owner-only Unix file permissions (0600). Keep secrets out of backups shared with others, screenshots, logs and source control. Use a trusted browser with Secure localhost cookie support. Disable network debugging, request recording, tunnels, proxies and browser extensions that capture traffic. Google redirects through a transient authorization code in the callback query. Never share or record that URL.

## Initial consent

1. Use Node 24. Sign in as Owner on localhost with the ordinary app, then stop the dev server. Keep the same browser session. Close environment file editors and stop concurrent writers.
2. From the repository root run `node --env-file=.env.local scripts/google-forms-bootstrap.mjs --initialize`. This starts a temporary Next development server bound to IPv4 loopback. Do not run alongside another server on port 3000.
3. Open http://localhost:3000/manage/dashboard/registrations/forms directly. Select **Authorize Google Forms**. Choose **udvab.ieeedu@gmail.com**, grant both read permissions and finish within five minutes. Each new attempt replaces the prior pending attempt.
4. The launcher validates the Owner session and active membership, single-use state, HttpOnly binding cookie and S256 PKCE. It checks exact scopes, verified Google UserInfo email and subject, then tests a refresh and verifies the same subject before saving. Only the refresh-token line is replaced using an exclusive private temporary file and rename. No token needs to be displayed or pasted.
5. Wait for the launcher to confirm “Forms grant saved.” After returning, stop the launcher with Ctrl+C. Restart with `npm run dev`, open the connection page again and select **Test connection**. This forces a refresh and Google identity check. The running launcher may still have the previous environment.

## Rotation and production

For an existing nonempty token follow the same procedure with `node --env-file=.env.local scripts/google-forms-bootstrap.mjs --rotate`. Google can expire External / Testing refresh tokens after seven days with Forms scopes. Rotation replaces the local value. It does not revoke earlier grants. Coordinate revocation carefully because Google revocation can affect other clients of the same project. After suspected compromise revoke the affected grant before obtaining a new one and recheck other integrations.

For production, complete applicable consent publishing and verification. Provision matching client settings and the validated grant through a protected server secret manager using a secure file import restricted to those four keys. Never upload the entire development file. Keep the exact loopback URI setting for this local-only authorization model. Production performs refresh and identity checks only. Restart all workers after rotation and test again. A hosted authorization flow would require a separate reviewed implementation. Do not deploy the launcher.

## Troubleshooting and manual checks

- Run `npm run typecheck`, `npm run lint` and `npm run build` with the launcher stopped.
- Confirm an Admin, including one with event form permissions, cannot see the link, access the page, initiate consent or test the grant. Check signed-out access as well.
- Missing client settings or a wrong callback should show **Not configured**. An empty token should show **Authorization required**. Check client type, exact URI, test-user list and both permissions if Google denies consent. Missing or extra scopes and unverified or different accounts fail closed.
- Cancel consent, try the wrong account, switch organizer sessions, let state expire and repeat a consumed callback using browser history without copying URLs. Confirm no replacement occurs. Cross-origin starts and unexpected hosts must fail. The normal server cannot start consent.
- For startup errors check Node version, port, working directory, file ownership, permissions and initialization versus rotation mode. If a crash leaves `.env.local.forms.lock`, treat it as a secret file. With all writers stopped, securely discard the stale file before retrying. Never edit the configuration during consent.
- Verify **Connected** after restart. A manual test bypasses cached access tokens. Ordinary checks reuse them per process until one minute before expiry and still check UserInfo. A revoked refresh grant may remain undetected while an access token works. Check **Authorization expired** with an expired test grant. Check **Connection unavailable** during a temporary Google outage and retry.
- Confirm registration redirects, organizer login and Gmail functionality remain unchanged. Check mobile layout, keyboard operation and pending feedback. Connection checks prove identity and granted scopes only. They do not verify individual form access or read responses.

See [Google web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) and [refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration).
