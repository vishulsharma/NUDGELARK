# Release verification

Run `pnpm lint`, `pnpm typecheck`, `node --test --test-concurrency=2 scripts/*.test.mjs`, and `pnpm build` against the exact integration commit. Record the commit and CI link in the plan.

## Hosted pilot gate

1. Compare hosted migration history with the integration branch and review schema changes in order. Test application compatibility and restore a backup into an isolated environment before asking for approval to deploy.
2. On the intended HTTPS origin, use two owner-controlled accounts to confirm the email callback, open the correct workspace, sign out, and handle expired links. Confirm a second workspace cannot read the first and a revoked member loses access.
3. Exercise import, scoring, CRM handoff and approval on fictional records. Verify that retrying a handoff or import does not create duplicates. Approve the exact message before any test delivery, use owner-controlled inboxes, and verify reply and suppression behavior.
4. Record the release owner, alert destination, the known-good app revision and the affected migration versions. Pause imports and dispatch if the release fails. Revert the app to the known-good version only if compatible with the schema and use a forward corrective migration for schema issues.

Hosted browser sign-in, mailbox integration and backup recovery require separate verification. Local fixture suites establish database and application behavior within their test environments.
