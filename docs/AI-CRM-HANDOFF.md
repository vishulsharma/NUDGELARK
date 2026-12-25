# Member 3 · AI and CRM handoff

## Local workflow

On the authenticated `/product` route, an active owner or editor reviews up to
25 current imported leads. Each score uses the saved agency profile and ICP,
the lead's recorded service and verification, and up to 25 recent authorized
observations for that lead. Evidence is scoped again in the pure qualification
core. Source text is not a model instruction; missing attributes remain unknown.

The deterministic score is a review aid, not a conversion probability. 40 points
are available for an exact agency service category, 30 for an exact saved ICP
service category, 5 per distinct active hiring/news/website category (15 total),
and 15 for recorded valid verification. Missing service context yields no score;
a mismatch needs review. Recorded signals do not establish purchase intent.
ICP categories are editable workspace assertions. Current CSV contacts have
unknown verification and provider verification is a labeled synthetic mock.

An owner/editor then explicitly marks the lead qualified and can explicitly
create one CRM deal; repeated handoff returns the existing ID. Mock leads never
enter the real CRM pipeline. The durable stages remain qualified, proposal,
negotiation, won and lost. The pipeline shows the 100 most recent deals.
Legacy opportunity handoff is preserved; the new imported-lead path separately
enforces source expiry. Legacy source permission revocation handling remains a
separate follow-up.

The model provider is **disabled** in the rendered product; no external calls
or charges occur. The optional new adapter accepts only reason/evidence IDs
and numeric deterministic attributes and may prioritize existing reasons, not
create claims, change scores or perform actions. It requires an atomic
workspace budget reservation before a bounded single request. Tests exercise
refusal, failure, timeout and the durable reservation ledger in local PGlite.
Migration `20261225075000_ai_budget.sql` stores an operator-approved allowance
per workspace and UTC calendar month in a private schema. An atomic guarded
counter and reservation row commit together. No cap row means no budget, and
unknown or failed provider outcomes are not automatically refunded. The
[server-side reservation adapter](../server/ai-budget.ts) uses the signed-in
session, not a service-role key. An active owner/editor can reserve only their
own workspace's quota via the RPC; this can exhaust their own quota but does not
call a model. Restrict provider execution to the server and add abuse controls,
actual cost accounting and approved provider-side limits before live activation.
No real provider or cap has been configured. The older adapter stays inert.

## Coordination with Members 1 and 2

- Member 1: review migration
  `supabase/migrations/20261225074000_ai_crm.sql`, the shared product page and
  modest brand-consistent styles. Review the additive budget and membership
  epoch migrations as well. Apply only in local verification or an approved
  migration window; do not deploy from this branch.
- Member 2: qualification uses workspace/lead IDs, the current ICP, source
  reference and expiry, and active signals with matching mock status and
  permission. The shared page changes overlap discovery work; resolve at
  integration, retaining permission filters, bounded lists and exact
  user-visible lead summaries. The offline AI/CRM browser suite extends
  Member 2's loopback fixture for new selects, review RPCs, drafts and CRM.
  The combined discovery and CRM UI still requires integration verification.

## Member 4 draft contract

Only qualified leads can create an immutable template proposal. Human content
review is owner-only and bound to the exact draft UUID; a newer version of the
same channel supersedes it. The templates use only the lead's company and
service snapshot and source reference; no model or custom claim is executed.
Email, LinkedIn and X each have independent version sequences. LinkedIn and X
remain manual only, without connected identity or handle.

Read `public.agency_current_drafts` under the authorized workspace. Its
security-invoker view provides:

- `workspace_id`, `lead_id`, immutable `id`, `channel`, `version`, `style`;
- exact `recipient_email` (nullable) and `recipient_label`, recorded
  `verification_status`, `subject` (nullable), `body`, `mock`;
- the immutable evidence array (IDs, labels, literal text and source reference),
  `permission_expires_at`, and version creation metadata;
- `review_scope = 'content_only'`, `review_decision`, `reviewed_by`,
  `reviewed_at`, `review_expires_at` and calculated `review_is_current`.

**This is not a dispatch approval.** Member 4 must bind the current immutable
version ID, exact sender, recipient, channel, subject, body and attachments to a
separate approval, recheck active permissions, recipient verification and
source expiry, suppression, replies, pause and quotas at dispatch, and reject
mock, stale, superseded or non-email versions. Existing mail-policy tables are
not changed by this workstream. Never copy a content approval onto an edited
message or send automatically.

Migration `20261225080000_draft_review_membership_epoch.sql` binds content
review to the active owner's membership epoch. Revocation, role change or
membership recreation cannot make an earlier approval current again. Historical
decisions predating the migration remain visible but are deliberately stale;
create and review a new version. Fresh, separately bound dispatch approval is
still required for any future email delivery.

The existing cross-team browser-compatibility correction in
`server/lead-import-core.ts` is reused byte-for-byte from the Member 2 branch
(`a924d9f`, blob `d8e0ce5`), avoiding a separate change to discovery logic.
Member 1's glob-based verification workflow is reused so the new regression
files run in CI. All 21 migrations from the current Member 2, 3 and 4 branches
applied in order to an isolated local PGlite database. This is a migration
compatibility smoke check, not a hosted rollout or integrated UI verification.


## Offline browser verification

`pnpm exec playwright test --config=playwright.ai-crm.config.ts` passed both
scenarios using a temporary Chromium executable and loopback synthetic Auth and
REST with the real local migrations. It checks keyboard and mobile workflow,
qualification and cited evidence, deal persistence, owner review and version
supersession, workspace isolation and manual-only synthetic drafts. The
fixture extends Member 2's discovery handlers; preserve the superset if the
two branches add the same fixture file during integration. The hosted
Supabase Auth callback and integrated discovery/CRM UI remain unverified.
