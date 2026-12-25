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

## Current integration record

The [production integration matrix](INTEGRATION.md) supersedes the historical branch notes below. The first integration check runs entirely on synthetic data. An owner should be able to create an agency, save business facts, import a customer pattern, accept a scheduled fixture signal and inspect the original citation. A synthetic discovery lead can have a reviewed proposal but cannot become a durable CRM deal. A permitted CSV lead can enter CRM by explicit decision. Source access never establishes contact permission.

A manual signal requires the actual observation time in UTC. Date parsing rejects future and impossible values. Recent lead search, status filters and ordering operate on the latest 25 authorized records. Search terms remain in the current view. A new manual or registered-source opportunity starts with unknown buyer needs. The newest evidence controls matching and CRM eligibility at the service level. A website marked filled stays out of matching when only SEO remains open.

| Check | Scope |
| --- | --- |
| `pnpm.cmd peers check` and `pnpm.cmd audit --json` | Dependency consistency and advisory counts |
| `pnpm.cmd lint` and `pnpm.cmd typecheck` | Source checks |
| `pnpm.cmd test:db` and `pnpm.cmd test:product-db` | Local and product workspace isolation |
| `node --test --test-concurrency=2 scripts/*.test.mjs` | All Node suites including migration, restore, model and mail policy |
| `pnpm.cmd build` | Next.js production build before browser suites |
| `pnpm.cmd test --workers=1 --output=test-results/demo` | Desktop and mobile prototypes |
| `pnpm.cmd exec playwright test --config playwright.ai-crm.config.ts` | Workspace creation, profile, ICP, shortlisting, qualification, review, CRM, outcomes, inbox and logout |
| `pnpm.cmd exec playwright test --config playwright.discovery.config.ts` | CSV replay and due fixture handoff |

### Local verification results

All commands above passed on Windows with Node 26.15.1 and pnpm 11.25.0. The dependency audit reported zero advisories. Both database scripts passed. The full Node run passed 48/48 including the two database checks. The production build passed. Edge passed 36/36 prototype cases on desktop and mobile, followed by 4/4 AI/CRM and 2/2 discovery scenarios on the updated product build. The signed-in suites use loopback Auth and REST fixtures with all 28 migrations applied to disposable PGlite. The callback test caught loopback host normalization. The CRM test exposed a signal timestamp failure. Both were fixed and rerun.

No live identity provider, model, discovery feed, email verification, mailbox, billing or hosting environment was used. Hosted restore, simultaneous database connections, real inbox acceptance and end-to-end provider checks remain unverified. The standard CI environment targets Node 24.

## Release record

- Foundation at discovery commit 24593f4 passed CI and local two-tenant tests. The real browser sign-in flow remains unverified.
- Local CRM handoff and evidence review are committed at 3f4e8a9. Eleven local tests passed across the product database, Auth callback, source input and matching suites. The service match is deterministic. The model adapter needs a configured provider. The CRM migration is pending deployment approval.
- ICP implemented locally. The product derives editable suggestions from a bounded customer CSV and saves aggregate evidence counts. The preview sample is fictional and cannot be saved through the form. Six parser and database tests pass. Aggregate counts remain workspace assertions under direct database access. Real customer data and hosted browser verification are pending.
- Leads implemented locally with bounded CSV ingest, source assertions, expiry, workspace deduplication and replay recovery. The licensed provider and verifier are offline mocks. CSV contacts remain unknown until a real verifier is integrated. Four parser and database tests pass. Live license and provider configuration remain open.
- Signals implemented locally for agency-supplied hiring, news and website observations. Records link to tenant leads and include provenance and expiry. The isolation test covers replay, revocation, stale evidence and cross-tenant access. Automated feeds still need provider selection and authorization.

## Data and discovery handoffs

- AI and CRM should resolve the active workspace on the server, then look up the saved `agency_icps` profile, the `agency_leads` row and its matching `agency_signals` within that workspace. Preserve record IDs, the ICP sample size and evidence counts, and each signal's source and timestamps in the review. Imported leads and legacy opportunities are separate records. The current matcher still reads legacy opportunities.
- Sequences should carry the lead ID, source kind, source reference, license reference, permission expiry, verification status and its check time. CSV permission is an agency assertion for internal evaluation. Mock labels and unknown verification do not establish delivery eligibility. Recheck authorization, source permission, verification, approval, and suppression before any future send.
- The CSV preview and server import share browser-compatible validation. Active discovery excludes expired leads and their signals. The signal insert trigger rechecks that the lead still has permission and prevents synthetic leads from supplying agency observations. Keep expired records available for retention and audit workflows.
- Local verification passed with `pnpm lint`, `pnpm typecheck`, `node --test --test-concurrency=2 scripts/*.test.mjs` (23 tests), `pnpm build`, and `pnpm test` (36 browser tests). The authenticated browser import flow and hosted migration remain unverified.
- Live acceptance still requires an approved minimized customer export, a licensed discovery provider and verifier, and permitted signal feeds. Re-run the isolation and expiry checks against the exact migration sequence before a hosted pilot. See [the release checklist](../PRODUCT_RELEASE.md).

### Signed-in import verification

After building, run `pnpm.cmd exec playwright test --config playwright.discovery.config.ts`. This runs the real sign-in form, callback and CSV server action in Edge. A loopback fixture substitutes Auth and the REST API, and writes run against embedded PostgreSQL under the authenticated role. The test uses synthetic accounts, files and lead records. It exercises the workspace boundary without issuing a real sign-in email.

Run `node --test scripts/signal-isolation.test.mjs` to verify the forward migration against an already populated local database. The suite retains the existing signal, permits a new in-scope signal and rejects stale, cross-workspace and synthetic-parent observations. Verify the hosted Auth and REST services separately in an approved staging project before pilot use.

### Automatic offline shortlist

On `/product`, save a service and signal age under **Offline discovery shortlist**. The open editor workspace checks for a due scan on mount, on becoming visible and once a minute while open. PostgreSQL locks the brief during a scan and schedules the next run 24 hours later. Pause disables due scans. Saving different criteria starts a new brief revision and supersedes its previous suggestions. An unattended worker and live feeds remain separate work.

Only a human can accept a suggestion. The handoff transaction creates or finds a tenant-scoped `agency_leads` row with `mock=true`, no contact and unknown verification. It attaches an `agency_signals` row with `mock=true`, an evidence reference and bounded observation and expiry dates. The Member 3 qualification workflow reads those existing records and the saved workspace profile and ICP. Member 3's workflow keeps mock leads out of the durable CRM pipeline. This PR supplies the input contract without merging the AI/CRM branch.

Run `node --test scripts/offline-discovery.test.mjs` and build before running the dedicated signed-in Edge suite above. The scheduler, data and handoff are local fixtures. Get explicit owner approval before connecting TheirStack or Hunter.

Local checks passed with `pnpm.cmd lint`, `pnpm.cmd typecheck`, `node --test --test-concurrency=2 scripts/*.test.mjs` (24 tests), `pnpm.cmd build`, and `pnpm.cmd exec playwright test --config playwright.discovery.config.ts` (two signed-in Edge tests). A separate embedded PostgreSQL check with Member 3's migration from `882ff09` confirmed that the synthetic lead can enter qualification review and that durable CRM creation rejects it. Hosted migrations and an integrated Member 3 browser flow remain unverified.

### Milestone 5 · Member 3 local verification

- Imported lead scoring now uses saved agency/ICP service categories, active
  same-lead signals and recorded verification, with scoped evidence,
  explanations and explicit unknowns. A model may only prioritize validated
  reasons; optional calls require budget reservation and bounded execution.
  The legacy optional opportunity model was disabled because it lacks the
  scoped budget contract. No provider is configured or called.
- Imported lead review and idempotent CRM handoff are durable, human-driven
  and tenant-scoped; mock leads cannot enter the real CRM. Immutable
  deterministic email/LinkedIn/X proposals include source snapshots and
  version-specific owner content decisions. Social channels stay manual;
  content review does not authorize dispatch.
- Local checks: `pnpm install --frozen-lockfile --ignore-scripts` passed;
  `pnpm lint` and `pnpm typecheck` passed; `node --test --test-concurrency=2 scripts/*.test.mjs`
  passed all 32 tests (including 15 AI checks and the CRM database suite).
  No paid provider, hosted database or outbound message was used.
- Merge coordination, missing live budget ledger, provider setup, sender-bound
  dispatch approval and authenticated browser checks are documented in
  [AI/CRM handoff](AI-CRM-HANDOFF.md). Migration 20261225074000 is verified in
  local PGlite only; hosted application requires owner release approval.
- The initial production build exposed an inherited browser-incompatible
  `node:net` import in the CSV parser. The exact already-existing parser
  fix from Member 2 (`a924d9f`, also on Member 1's branch) is included to
  unblock builds; the three lead-import tests passed again. Member 1's
  planned glob-based CI command will include the new milestone tests.
- Final `NEXT_TELEMETRY_DISABLED=1 pnpm build` passed after that correction,
  including TypeScript and route generation. A local production HTTP smoke
  returned the expected unconfigured `/product` state. The signed-in
  responsive and keyboard browser checks were not run: this executor has no
  supported Playwright Edge browser or authorized hosted test configuration.
  The authenticated AI/CRM browser fixture remains an integration follow-up.

### Milestone 5 · Member 3 follow-up

- Added an operator-approved, default-deny UTC-month budget ledger with
  atomic worst-case reservations in `20261225075000_ai_budget.sql`. The
  server-side reservation helper uses the signed-in session; no provider or
  spending cap is configured. An offline failure test confirms a committed
  reservation remains charged against the allowance and blocks another call.
- Added permanent content approval revocation across role changes and
  membership recreation in `20261225080000_draft_review_membership_epoch.sql`.
  Pre-migration reviews remain historical and require a new version and review.
- Frozen dependencies installed; lint and typecheck passed. The full local
  Node regression command (`node --test --test-concurrency=2 scripts/*.test.mjs`)
  passed 34/34. CI uses the same glob-based command as Member 1.
- All 21 migrations from current Member 2, 3 and 4 branches applied in
  timestamp order in a temporary local PGlite database. No branch was merged
  and no remote database was touched.
- Hosted migrations, provider selection and actual cost reconciliation,
  independent hosted concurrent-session tests, approved spending caps, and
  Member 4's exact sender-bound dispatch integration are still release gates.
  No external provider, outbound message or production environment was used.
- Production build and offline authenticated AI/CRM browser suite passed:
  2/2 focused scenarios (390px, keyboard, cited score, qualified lead CRM,
  deal stage persistence, approval supersession, tenant isolation and
  synthetic-only social drafts). Existing prototype browser coverage passed
  across the run and targeted rechecks (36 cases). Reused Member 2's current
  landing-page selector; two intermittent mobile timeouts in a concurrent
  rerun passed when tested serially. Temporary local Chromium was used because
  Edge was not installed; hosted browser and actual delivery remain unverified.

- Mail/inbox first offline increment (Member 4): owner-only immutable local review snapshots supersede earlier holds; recorded replies and suppressions atomically cancel held rows; the manual reply RPC deduplicates exact metadata, rejects collisions, and honors older opt-outs. The targeted PGlite test covers tenant isolation, replay, stale owner/source/approval, role checks and attempts to set a sent state. This is a held/cancelled ledger, not a delivery worker or dispatch authorization. See [the mail handoff](TEAM-mail-inbox.md). Milestones 6–7 remain open: integrate the Member 3 draft contract, add scheduled capped mock execution and reconciliation, classification/review drafts, then configure scoped provider OAuth and owner-controlled test mailboxes with approval. No hosted migration or provider action was performed.
  - Local checks: `pnpm lint`, `pnpm typecheck`, `pnpm test:product-db`, `pnpm test:db`, and `node --test --test-concurrency=1 scripts/*.test.mjs` passed (24 tests in the final command). The mail test also passed in a disposable schema with the Member 2 and Member 3 branch migrations added. `NEXT_TELEMETRY_DISABLED=1 pnpm build` failed in the existing discovery client import of `node:net` (`server/lead-import-core.ts`); Member 2's branch already contains the browser-compatible parser change, which is intentionally not copied into the mail branch. Playwright was skipped because the build failed and Edge is not installed. No hosted or provider checks were attempted.
- Member 4 phase 2: wired offline sequence approval to Member 3's current immutable email version, content-review expiry, exact preview and authorization epoch. Pinned the two unchanged Member 3 prerequisite migrations from `fd47568` pending the shared feature branch merge. Tenant-scoped mock-only sequence settings, steps and approved snapshots implement a local IANA-time window, daily workspace quota, pause, deterministic due-step tick, idempotent scheduling, a 24-hour follow-up delay, and cancellation on replies, suppressions, stale draft/verification/permission or membership changes. Only fictional verified mock addresses can be rehearsed; no real recipient, SMTP/OAuth, periodic worker or sent state. See [Member 4 phase 2 API and tests](TEAM-mail-inbox.md#phase-2--current-draft-integration-and-mock-scheduler). The provisional limits are five steps, 1–100 mock simulations per local day, one pending step per lead and a seven-day maximum approval window; the next step needs its own current reviewed version. Real dispatch approval, worker/reconciliation, scheduler UI, inbox classification and provider setup remain outstanding.
  - Phase 2 checks: `pnpm lint`, `pnpm typecheck` and `node --test --test-concurrency=1 scripts/*.test.mjs` passed (25 tests). In a disposable checkout with Member 2's two additive migrations and Member 3's AI budget migration and original three regression suites, both mail suites and all three AI/CRM suites passed (five tests). The new scheduler migration uses the distinct version 20261225123000 after Member 2's 20261225122000 discovery migration. `NEXT_TELEMETRY_DISABLED=1 pnpm build` remains blocked by the same pre-existing discovery `node:net` client import; Member 2's fix is on its separate branch. Browser, hosted database, concurrent PostgreSQL sessions and live provider verification were not run. The tests use PGlite transactions and explicit local mock ticks, not a production worker.
- Member 4 phase 3: the local background mock worker adds durable queue jobs, fenced 60-second leases, at most three claims, per-day mock attempt quota reservations, 1/5-minute retry backoff, private idempotent mock receipts and reconciliation of ambiguous/expired attempts (no retry until authoritative absence). Pause, reply/opt-out, stale draft/source/membership and cancellation are rechecked at submission. Previously simulated scheduler rows are not replayed; new admissions are distinct from confirmed mock acceptance and follow-up requires an earlier confirmed receipt plus a 24-hour delay. The local CLI has explicit fixture initialization, one-shot or five-second polling, a process lock and graceful shutdown. See [phase 3 protocol and run commands](TEAM-mail-inbox.md#phase-3--durable-background-mock-worker-and-reconciliation). No automatic hosted worker or live send. Real provider authorization, isolation, identity, token storage, reconciliation semantics, monitoring, UI and classification remain open.
  - Phase 3 checks: `pnpm lint`, `pnpm typecheck`, and `node --test --test-concurrency=1 scripts/*.test.mjs` passed (26 tests). With Member 2's two additive discovery migrations and Member 3's AI budget migration and original three database suites in a disposable local workspace, the three mail suites and all three AI/CRM suites passed (6 tests). CLI smoke: `--init-demo` created two approved synthetic steps; first `--once` admitted/claimed/confirmed exactly two, second `--once` processed zero; `--loop` ran two polls then shut down on SIGTERM with the lock released. `NEXT_TELEMETRY_DISABLED=1 pnpm build` still fails in the unchanged discovery `node:net` client import; PR #3 contains its fix. Playwright, hosted/multi-session database and live mailbox tests were not run. No hosted deployment, real mailbox access or actual sends.
- Member 4 phase 4: added the authenticated standalone `/product/inbox` synthetic reply workbench, atomic body/receipt ingestion with exact replay and existing worker cancellation, six conservative English classifications, sticky clear unsubscribe suppression and owner resolution of ambiguous opt-outs. Positive/negative response suggestions are offline vetted recipes, with editable immutable versions and owner-only exact-content review. New context, suppression, permission expiry, version changes and owner epoch revocation invalidate approval. The optional model recipe selector has bounded inputs/output, a budget reservation gate and deadline; no live model adapter or reply dispatch is configured. See [phase 4 contract and release gates](TEAM-mail-inbox.md#phase-4--inbox-intelligence-offline). Live mailbox sync, multilingual classifier evaluation, production model approval, full inbox pagination and separately authorized dispatch remain outstanding.
  - Phase 4 checks: `pnpm typecheck`, `pnpm lint` and `node --test --test-concurrency=1 scripts/*.test.mjs` passed (28 tests). With Member 2's two additive discovery migrations and Member 3's budget migration and three AI/CRM suites in a disposable schema, all eight tests passed. The original branch's `NEXT_TELEMETRY_DISABLED=1 pnpm build` failed at the pre-existing discovery `node:net` client import. A disposable build with Member 2's existing parser fix compiled and generated the dynamic `/product/inbox` route; an HTTP smoke request returned 200 and verified the unauthenticated sign-in gate. Local browser check could not launch Chromium (binary missing) and configured Edge is absent, so authenticated interactions, keyboard and narrow-screen browser verification remain unverified. No hosted or provider activity was performed.
- Member 4 phase 5: implemented the disabled-by-default `/product/mailboxes` controlled pilot with real Gmail/Outlook delegated OAuth/PKCE adapters, verified-session/owner-epoch-bound one-use state, recent-sign-in authorization, AES-GCM token/verifier envelopes, private per-workspace/provider capability-gated RPC, fenced refresh/operation leases and disconnect. Gmail history and Graph Inbox delta sync commit only matching fixed self-test metadata + cursor atomically; provider message IDs deduplicate across reconnects. An explicit exact-content checkbox, dedicated allowlisted self-recipient, separate environment/DB send enable, existing pause/suppression, rolling one-per-24-hour cap and durable uncertainty-before-submit prohibit arbitrary or repeated sends. Provider acceptance is not receipt; only positive inbox observation resolves uncertainty. No production lead or background provider execution. The opt-in OpenAI recipe selector uses Member 3's byte-identical pinned budget migration `20261225075000_ai_budget.sql`, fresh owner preflight, an idempotent per-request reservation, strict schema, no raw customer/mailbox text or tools, and immutable content review. See [Phase 5 setup, contract and gates](TEAM-mail-inbox.md#phase-5--gmail-and-outlook-controlled-mailbox-pilot). OAuth registrations, dedicated mailbox allowlist and consent, isolated hosted application/migrations, model project and worst-case price/monthly allowance need separate approval and operator setup; all flags remain disabled. General reply-body sync, continuous provider worker identity and production dispatch remain open.
  - Phase 5 checks: `pnpm typecheck`, `pnpm lint`, and `node --test --test-concurrency=1 scripts/*.test.mjs` passed (31 tests). In a disposable schema with Member 2's two additive migrations and Member 3's original AI/CRM regression suites, 11/11 passed (the budget migration is already byte-identical in this branch). Original branch `NEXT_TELEMETRY_DISABLED=1 pnpm build` remains blocked by Member 2's existing `node:net` client import; a disposable build with that branch's exact parser fix compiled and generated `/product/mailboxes` and `/product/mailboxes/callback/[provider]`. HTTP smoke: disabled route returned 200, unauthenticated callback returned 303 to failure notice with private/no-store and no-referrer headers. Browser executable unavailable (Edge absent, Chromium wrapper has no binary); authenticated OAuth/keyboard/mobile, actual provider calls, hosted migration and multiconnection PostgreSQL checks not run. No real mailbox connected, email sent, token acquired, model invocation or paid usage.
