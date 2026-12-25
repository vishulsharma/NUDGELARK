# Threat model and acceptance tests

Assets include mailbox access, prospect records, private portfolios, approvals, spending limits and sender reputation. Trust boundaries lie between external content, the browser, server, model, storage and delivery providers.

The [offline discovery tests](scripts/offline-discovery.test.mjs) cover cross-workspace selection, viewer and revoked access, source expiry, superseded briefs, paused scans and repeated handoff. The scan uses server-owned fixtures and the handoff creates a mock lead with no email address. Any future background worker needs its own scoped identity, cancellation and provider permission checks.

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

## Member 3 local changes

The imported lead core refuses out-of-scope, expired or mismatched synthetic
evidence, and its optional model output is restricted to allowed reason and
citation identifiers. The [qualification tests](scripts/lead-qualification.test.mjs)
exercise unsupported citations, injection data, quota refusal, concurrency and
provider failure. The [CRM isolation tests](scripts/ai-crm-isolation.test.mjs)
cover database role checks, idempotent handoff and version-specific decisions.
The [budget ledger test](scripts/ai-budget.test.mjs) exercises default denial,
role and tenant boundaries, invalid limits, cap exhaustion and recorded
reservations. The [membership epoch test](scripts/draft-review-epoch.test.mjs)
exercises prior approvals, revocation/restoration, role changes and recreation.
The reservation RPC cannot trigger a provider, but authorized owners/editors
can exhaust their own workspace's allowance; add abuse limits before enabling
live model execution. Hosted concurrent-session checks, actual provider cost
accounting and migration verification remain open. Exact sender/dispatch
approval is still Member 4's responsibility; content review by itself cannot
authorize sending.

Member 4's offline inbox stores fictional untrusted reply text for active workspace owners/editors only. [Inbox regression tests](scripts/inbox-intelligence.test.mjs) exercise immutable event replay/collision, cross-tenant and viewer refusal, cancellation on replies, sticky suppression, ambiguous opt-out review, exact version approvals and owner epoch revocation. The optional constrained proposal adapter receives intent and recipe IDs, not raw email, and is disabled by default; actual templates carry no model-supplied claims. Local classification is English-only and fallible, and content approval is not dispatch authorization. See [the inbox release gates](docs/TEAM-mail-inbox.md#phase-4--inbox-intelligence-offline) before enabling real sync, model processing or sending; retention, authenticated browser and multi-session tests remain required.

Phase 5 adds a disabled-by-default dedicated-mailbox pilot. A server capability scoped to an operator-provisioned workspace/provider complements the current owner session and epoch; fresh verified AMR and one-use PKCE state bind authorization to the initiating session. AES-GCM envelopes bind secrets to the connection context, and a fenced pending-refresh state prevents blind refresh reuse after a crash. Only the fixed self-addressed diagnostic can use the pilot sender; uncertain reservations are persisted before submission and cannot be retried. Sync commits cursor and unique matching test observations together without storing unrelated mail or body text. [Mailbox tests](scripts/mailbox-pilot.test.mjs) cover these boundaries with fake HTTP and local PGlite. [Phase 5 release gates](docs/TEAM-mail-inbox.md#phase-5--gmail-and-outlook-controlled-mailbox-pilot) require TLS and credential/callback redaction verification, actual OAuth/account consent checks, provider and multi-session PostgreSQL exercises, token cleanup/retention, incident/rotation rehearsal, and a dedicated service identity before a background or lead-facing release. Provider observation is not proof of authorship; an already submitted message cannot be recalled. The optional model recipe adapter reserves the Member 3 monthly budget idempotently and cannot send or access mailbox secrets or raw text.

## Integration regressions

[Service tests](scripts/service-opportunities.test.mjs) challenge stale revisions, permission expiry, conflicting service states and cross-tenant writes. [Business context tests](scripts/context-expiry.test.mjs) check approval replay after facts change and old facts are restored. [Outcome tests](scripts/product-outcomes.test.mjs) check stale evidence, duplicate counting and revoked reviewers. [Restore tests](scripts/product-restore.test.mjs) recheck tenant policies and revoked access in a separate embedded database. Hosted restoration and concurrent sessions remain open. An untrusted buyer statement can still mislead a reviewer. A second source with a different ID is not automatically reconciled.
