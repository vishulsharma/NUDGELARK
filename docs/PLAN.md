# Nudgelark outbound SaaS plan

Build on feat/lead-engine and reuse Nudgelark screens, brand and copy. PumpGTM is a feature reference only. Use synthetic fixtures and clearly labeled mocks for missing integrations. Ask before spending, deploying, or deleting data. Commit each verified milestone and record its evidence here.

| Milestone | Done when | Monthly planning allowance (USD) |
| --- | --- | --- |
| 1. Foundation | Supabase sign-in and sign-out work on the intended origin; two tenants cannot access each other's rows; revoked users lose access; CI passes. | $0 local, $25–60 hosted database and app |
| 2. Customer ICP | A permitted customer CSV yields an editable profile with sample size and source evidence; missing fields remain unknown. | $0 incremental |
| 3. Leads | CSV and one licensed source normalize and dedupe by tenant; verification records valid, invalid, risky or unknown; replay does not duplicate records. | $0 mock, $50–300 data and verification |
| 4. Signals | Approved hiring, news and website sources produce timestamped, cited signals; stale or unlicensed signals are refused. | $0 mock, $0–100 live |
| 5. AI | Scores and drafts cite tenant evidence; unsupported claims are rejected; human review and cost limits are tested. | $0 mock, $5–50 model usage |
| 6. Sequences | Gmail/Outlook test inboxes receive only approved versions; daily limits, scheduling, retries, unsubscribe and suppression pass. | $0 mock, $0–30 incremental mailbox costs |
| 7. Inbox | Replies sync once, stop follow-ups, and can be classified and drafted for review. | $0 mock, $0–25 incremental worker usage |
| 8. Analytics and billing | Delivery and reply counts reconcile; billing sandbox verifies entitlements, duplicate events and cancellation. | $0 mock, $0–25 platform plus transaction fees |

Planning estimates are illustrative and depend on volume, license and existing subscriptions. Local mocks incur $0 in incremental provider charges. The hosted pilot allowance is roughly $80–590/month before payment fees. Confirm vendor quotes before any purchase.

## Accounts, data and secrets

- Existing GitHub and Supabase access. For an authorized deployment, supply the exact HTTPS origin and Supabase project URL and publishable key. Use an admin connection for migrations; the app does not need a service role key for normal requests.
- A minimized export of existing customers you are permitted to use. Suggested columns are company domain, industry, size band, region, purchased service and outcome. Omit personal contact details for ICP.
- One licensed lead-data API account, its server API key and its permitted use terms. Provide an email verification key if verification is not included.
- Approved hiring/news/website feeds and API keys where required. LinkedIn and X are manual-send draft channels only.
- An approved model project, server API key and spending cap.
- Google Cloud OAuth and Microsoft Entra app registrations, client IDs/secrets, exact callbacks and your dedicated test inboxes. Connect through OAuth. Use a server-side key for mailbox token storage.
- A billing sandbox account, test API and webhook signing keys, and test price IDs.

Place secrets in the gitignored local environment or an approved secret manager, never in chat, code, fixtures, or Git.

## Release record

- Foundation at discovery commit 24593f4 passed CI and local two-tenant tests. The real browser sign-in flow remains unverified.
- Local CRM handoff and evidence review are committed at 3f4e8a9. Eleven local tests passed across the product database, Auth callback, source input and matching suites. The service match is deterministic. The model adapter needs a configured provider. The CRM migration is pending deployment approval.
- ICP implemented locally. The product derives editable suggestions from a bounded customer CSV and saves aggregate evidence counts. The preview sample is fictional and cannot be saved through the form. Six parser and database tests pass. Aggregate counts remain workspace assertions under direct database access. Real customer data and hosted browser verification are pending.
- Leads implemented locally with bounded CSV ingest, source assertions, expiry, workspace deduplication and replay recovery. The licensed provider and verifier are offline mocks. CSV contacts remain unknown until a real verifier is integrated. Four parser and database tests pass. Live license and provider configuration remain open.
- Signals implemented locally for agency-supplied hiring, news and website observations. Records link to tenant leads and include provenance and expiry. The isolation test covers replay, revocation, stale evidence and cross-tenant access. Automated feeds still need provider selection and authorization.
- Mail/inbox first offline increment (Member 4): owner-only immutable local review snapshots supersede earlier holds; recorded replies and suppressions atomically cancel held rows; the manual reply RPC deduplicates exact metadata, rejects collisions, and honors older opt-outs. The targeted PGlite test covers tenant isolation, replay, stale owner/source/approval, role checks and attempts to set a sent state. This is a held/cancelled ledger, not a delivery worker or dispatch authorization. See [the mail handoff](TEAM-mail-inbox.md). Milestones 6–7 remain open: integrate the Member 3 draft contract, add scheduled capped mock execution and reconciliation, classification/review drafts, then configure scoped provider OAuth and owner-controlled test mailboxes with approval. No hosted migration or provider action was performed.
  - Local checks: `pnpm lint`, `pnpm typecheck`, `pnpm test:product-db`, `pnpm test:db`, and `node --test --test-concurrency=1 scripts/*.test.mjs` passed (24 tests in the final command). The mail test also passed in a disposable schema with the Member 2 and Member 3 branch migrations added. `NEXT_TELEMETRY_DISABLED=1 pnpm build` failed in the existing discovery client import of `node:net` (`server/lead-import-core.ts`); Member 2's branch already contains the browser-compatible parser change, which is intentionally not copied into the mail branch. Playwright was skipped because the build failed and Edge is not installed. No hosted or provider checks were attempted.
