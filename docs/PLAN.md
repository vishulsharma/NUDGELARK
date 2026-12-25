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
