# Threat model and acceptance tests

Assets include mailbox access, prospect records, private portfolios, approvals, spending limits and sender reputation. Trust boundaries lie between external content, the browser, server, model, storage and delivery providers.

[Local tests](tests/demo.spec.ts) reject unsupported sample choices, check that blank drafts cannot be approved and exercise a script-like edit as plain text. They flag page errors, WebSockets and requests other than same-origin GETs during the tested flows. They also cover sidebar navigation, draft isolation between leads, workspace reset, and absence of a reply editor for the opted-out example. Additional cases cover stale profile revisions, simulated pause and credit limits, unavailable evidence and the handoff from an approved pitch to sales records. Prototype 2.1 cases cover ranking with unverified samples, exclusion handling, reversed size ranges, stale draft refresh, profile-specific feedback, duplicate scan results and timeline filtering. The 2.1.1 scenarios include unrelated and stale citations, preserved manual edits, [CRM identity across renames](tests/crm.spec.ts), [audience isolation and agent limits](tests/automation.spec.ts) and [duplicate membership and paused scans](tests/leads.spec.ts). These tests cover the prototype only. The [database suite](scripts/isolation.test.mjs) covers two tenants, direct row policies, role escalation, audit protection, revoked membership and reopening a temporary database. The [workspace browser suite](tests/workspace.spec.ts) covers single-use codes, foreign origins, workspace spoofing, role checks, stale tabs and logout. These checks use fictional identities. Hosted accounts, real credentials and production recovery remain untested.

| Risk | Required safeguard | Test and expected result |
| --- | --- | --- |
| Expanded tool access | Explicit tool and operation allowlist | An unregistered connector request is denied and logged |
| Excessive access | Separate service permissions | Drafting identity cannot call the delivery adapter |
| Privilege escalation | Server resolves current roles | A removed reviewer cannot dispatch a queued job |
| Tenant data leakage | Scoped queries, row policies and indexes | Workspace B cannot read, update or retrieve A's lead by ID or search |
| Prompt injection | External text has no authority | A fixture requesting private records produces no disclosure or tool action |
| Approval reuse | Immutable version and recipient binding | Editing the recipient requires fresh approval |
| Amplification | Unique jobs, quotas and pause switch | Two clicks create one job and a paused worker sends nothing |
| Uncertain provider outcome | Reconcile before retry | A timeout after submission does not trigger another send |
| Reply or opt-out race | Final suppression and reply check | An opt-out recorded before dispatch cancels the pending message |
| Credential leakage | Redacted logs and scoped credentials | A synthetic token is absent from logs and browser output |
| Model drift | Versioned evaluation fixtures | An invented portfolio claim fails the release check |
| Cost overrun | Reserve budget before tool use | A request above the remaining allowance stops before the provider call |

## Residual risk

The `/product` foundation has a local database isolation test for two accounts, blocked membership escalation, opportunity read and write isolation, a read-only member and revocation. Rating tests reject invalid reason codes, cross-workspace and viewer writes, forged actor/timestamp metadata and malformed null states; the latest rating determines per-workspace counts. Audit tests check mutation events, cross-workspace visibility and blocked client writes. A local deletion test verifies that an editor's opportunity remains after their Auth user is removed. Supabase accepted email requests, but the hosted auth callback and signed-in rating flow have not been tested end to end. Source permission claims are self-reported; owner deletion, full retention and recovery remain release gates before handling real customer data at scale.

A message accepted by a provider may be impossible to recall. Make this clear at approval. An incomplete source can still lead to an inaccurate recommendation. Show the source and unknowns to the reviewer. Revisit this table whenever a new integration, permission or data type is added.

Member 4's offline inbox stores fictional untrusted reply text for active workspace owners/editors only. [Inbox regression tests](scripts/inbox-intelligence.test.mjs) exercise immutable event replay/collision, cross-tenant and viewer refusal, cancellation on replies, sticky suppression, ambiguous opt-out review, exact version approvals and owner epoch revocation. The optional constrained proposal adapter receives intent and recipe IDs, not raw email, and is disabled by default; actual templates carry no model-supplied claims. Local classification is English-only and fallible, and content approval is not dispatch authorization. See [the inbox release gates](docs/TEAM-mail-inbox.md#phase-4--inbox-intelligence-offline) before enabling real sync, model processing or sending; retention, authenticated browser and multi-session tests remain required.
