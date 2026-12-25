# Product release checklist

This checklist applies to the Supabase-backed `/product` path. The `/dashboard` and `/workspace` routes are local prototypes. No public deployment is recorded here.

## Current evidence

- The hosted Nudgelark project has the product schema with row security. Local database tests exercise two workspaces, role denial, revocation, opportunity changes and audit protection.
- Supabase accepted email sign-in requests, but a browser has not completed the Auth callback. The account and private workspace flow remain unverified.
- The CI workflow runs lint, typecheck, both database suites and the build without project credentials. Its [Verify run](https://github.com/vishulsharma/NUDGELARK/actions/runs/51587731955) passed on `feat/lead-engine` at `82bc2d6`. The existing Playwright suite requires Microsoft Edge and covers the prototypes; it does not cover a hosted signed-in product flow.

## Before a pilot with real agency information

1. Verify the deployed HTTPS origin, Supabase Auth site URL and exact `/product/auth/callback` allowlist entry. Complete sign-in, sign-out, expired-link and resend-limit checks in a browser.
2. Create two pilot workspaces with test accounts. Confirm that each can create a profile and opportunity, change review status, rate relevance with a reason, see workspace counts and its own audit history. Verify that an editor cannot see another workspace and a viewer cannot edit. Revoke a member and verify access ends immediately.
3. Define and test owner deletion, workspace deletion, retention and export for profiles, opportunities, audit rows and backups. A local database test confirms an editor's opportunities survive user deletion, but the hosted deletion flow is unverified. Restore a backup into an isolated environment and verify data and policies there before relying on recovery.
4. Configure monitored transactional email, abuse limits and sender authentication. Check delivery and bounce behavior with test inboxes. Avoid sending outreach from this product path.
5. Run CI on the exact commit and review the migration sequence against the hosted project. Check Supabase security, performance and health advisories. Record any accepted exception with its reason and expiry.
6. Check narrow-screen layout, keyboard operation and screen-reader labels on the authenticated product page. Verify errors preserve a clear recovery path.

## Monitoring during a pilot

- For agency-provided sources, track permission expiry, failed imports, duplicate item IDs and source audit events. An enabled source with expired permission must still reject imports. Source registration records an owner's assertion; it does not verify the underlying rights.
- Watch Auth failure and email rate-limit counts, server errors, failed database actions and unexpected denials. Keep secrets, links, raw briefs and personal details out of logs.
- Check audit event volume against successful mutations and investigate gaps. The current events cover workspace creation, profile edits, opportunity additions, review changes and relevance ratings.
- Review storage growth and backup success on a schedule. Record who responds to alerts and how quickly.

## Rollback

- If source imports fail or permission is withdrawn, disable the affected source and pause imports. Preserve source IDs and imported opportunity provenance for reconciliation; use a forward migration rather than dropping those records.
- Keep the last known good application commit and deployment artifact. If a release causes errors, stop new traffic to that release and redeploy the known good artifact.
- Apply database changes as forward migrations. Do not assume an old app works with a new schema: test compatibility before release. For a harmful data migration, pause writes, preserve evidence and restore an isolated backup before any production recovery decision.
- After rollback, verify Auth, tenant isolation and the audit trail with test accounts, then reconcile any failed or repeated actions. No live message delivery exists in `/product` today.
