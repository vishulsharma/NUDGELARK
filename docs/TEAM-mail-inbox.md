# Member 4 · Sequences and inbox

## Assignment

Own Gmail and Outlook adapters, scheduling, caps, approvals, unsubscribe, suppression, reply sync, classification and suggested replies.

## Done when

Message edits invalidate approval. Retries cannot double-send. Replies and opt-outs block follow-ups. Connect only owner-controlled test inboxes.

## Delivery

Follow AGENTS.md and docs/PLAN.md. Use labeled mocks for missing services, keep secrets out of Git, and use LinkedIn/X drafts for manual sending only. Ask before spending, deployment or deletion. Run targeted tests, update the plan, commit and push here. Open your PR against feat/lead-engine. Preserve Nudgelark branding.

## Offline lifecycle increment

**Outcome:** a member can record a manual reply or clear opt-out without losing the
pause on a held message, even when the same event arrives twice or an old event
arrives later. An active owner can replace a local content snapshot; its previous
hold cannot be queued again. Acceptance is exercised with synthetic records in
`node --test scripts/mail-policy.test.mjs`.

- Mail approvals are immutable local snapshots. A new snapshot for one lead
  invalidates the previous snapshot (this first slice is not a multi-step
  sequence). Holds require current owner approval (seven days maximum), a
  matching contact and unexpired source permission. Unknown verification may be
  held for offline review only. A hold has no sender or dispatch authority.
- `public.hold_approved_mail(approval_id)` returns a unique held-row UUID on
  repeated requests. Held rows can only move to cancelled in database code.
- `public.record_offline_mail_reply(lead_id,message_id,sender,received_at,opt_out)`
  records a manual receipt; identical replay returns the same UUID and a change
  to lead, sender, time or opt-out under the same event ID is refused. Sender
  must match the tenant-scoped lead. The ID is workspace-scoped, not yet a
  provider/mailbox event ID. Any reply cancels existing holds; a clear opt-out
  also writes a permanent suppression. The event ID and sender are manually
  asserted, not authenticated provider data.
- Workspace-scoped transaction locks serialize local approval, hold, reply and
  suppression mutations. Older events cannot undo a recorded pause. Direct
  authenticated writes cannot set cancellation metadata, opt-out flags, actor
  metadata, or a sent state.
- The migration cancels pre-existing held snapshots rather than treating
  legacy reviews as current; no rows are deleted. An owner can review a new
  snapshot locally, but it remains unable to dispatch.

## Dependencies and handoffs

Member 2: current `agency_leads` carries the workspace/lead IDs, normalized
email, verification status and timestamp, mock flag, provenance and permission
expiry. CSV addresses are unknown and mock provider records are fictional.
Before live dispatch, require separately verified eligibility and explicit
outreach authorization; existing source registration is for internal evaluation.

Member 3: the team/ai-crm branch documents `agency_current_drafts` and its
immutable version UUID, exact content, review scope, recipient, evidence and
expiry. Its content-only approval is not dispatch authorization. Do not attach
a live sender to the legacy mail approval schema. After integration, bind the
current draft UUID, sender, recipient, subject, body and attachments (or an
explicit no-attachments policy) to a separate owner dispatch approval; reject
newer versions, stale reviews, mock rows, non-email channels and unknown
eligibility. A membership epoch or equivalent invalidation on revocation and
restoration is still needed before a real executor is allowed.

Member 5: scope all aggregate reads by workspace; unique hold ID
(`agency_mail_outbox.id`), reply ID
(`agency_mail_replies.id`) and suppression key
(`workspace_id,recipient_email`) are the offline deduplication keys.
`state='cancelled'`, `cancel_reason` and `cancelled_at` describe cancellation;
`received_at` is the asserted reply time, not ingestion time. Never count a
held/cancelled row as delivery, and never copy raw email text into analytics.
Agree a durable provider event contract before connecting real mailboxes.

Member 1: review the additive migration
[20261225121000_mail_inbox_lifecycle.sql](../supabase/migrations/20261225121000_mail_inbox_lifecycle.sql)
after the existing offline policy migration. No shared product UI or other
member's migration was changed. Do not apply to hosted Supabase without an
approved migration window.

## Release gates

No email is sent, scheduled or received from a provider in this increment.
A held row cannot be dispatched. Future work: separate version-bound dispatch
approval, scheduling/time zones/caps/pause, durable mock delivery and uncertain
outcome reconciliation, mailbox-scoped authenticated reply sync, classification
and draft-for-review, Gmail/Outlook OAuth with encrypted server token storage,
and owner-controlled test delivery. Real credentials, recipient authorization,
monitoring, emergency stop and reconciliation rehearsal are required before
live use. The current migration is additive; if integration must be paused,
leave mail held/cancelled and keep all sending disabled. Never reverse a
suppression or replay an uncertain send to roll back a release.

## Phase 2 · Current draft integration and mock scheduler

The exact prerequisites from Member 3's commit `fd47568` are included
**byte-for-byte**: [AI/CRM](../supabase/migrations/20261225074000_ai_crm.sql)
and [review membership epoch](../supabase/migrations/20261225080000_draft_review_membership_epoch.sql).
Their PR is still separate. Preserve those filenames/blob contents on merge;
do not apply the same migrations under new names. The AI budget, product UI
and model changes are not part of this scheduler. Member 1 should review
[the scheduler migration](../supabase/migrations/20261225123000_offline_sequence_scheduler.sql)
in the combined migration order before any hosted rollout.

### Workflow and API

The only eligible recipients and senders are fictional `*.example.test`
addresses. The lead and its current Member 3 email draft must both be marked
mock, have valid synthetic verification, current qualified status and
unexpired permission. Real leads, unknown/risky/invalid verification, social
drafts and stale review epochs are refused. This is distinct from **live**
dispatch authority: a future live executor must reject mock data and obtain
separate lawful outreach permission, real verification and provider-bound
approval. The old mail approval/hold tables are unchanged and cannot authorize
sequence execution.

1. Create and approve an exact email version with Member 3's
   `create_lead_draft` and `review_lead_draft`. Fetch the preview from
   `agency_current_drafts` (workspace RLS applies).
2. Owner explicitly confirms the exact preview via
   `approve_offline_sequence_draft(draft_version_id, sender_email, recipient_email, subject, body)`.
   Database copies the immutable content and binds the version UUID, sender,
   recipient, email channel, no attachments, approver and membership epoch.
   Content review alone cannot queue a step. Repeating the same approval
   returns its UUID; changes require a new reviewed version.
3. Owner configures `configure_offline_mail_schedule(workspace_id, time_zone,
   window_start, window_end, daily_cap, paused)`. Use an IANA zone such as
   `Asia/Kolkata`, a same-day local window and a cap of 1–100. End is exclusive;
   overnight windows are not supported. Pause is an explicit owner decision.
   Time zone changes are refused after the first simulated event to avoid
   resetting a daily quota.
4. Owner/editor calls `schedule_offline_sequence_step(approval_id, scheduled_for)`
   with an ISO 8601 timestamp including its UTC offset. The job is durable and
   must be scheduled before the approval's expiry. Repeating an identical
   request returns the same step UUID (inspect its state); changing the
   schedule for that version is refused. Each lead supports up to five
   simulated positions, with one pending step at a time and a minimum 24-hour
   wait after the previous simulation. A new follow-up needs its own current
   reviewed draft and separate approval; there is no automatic copy or
   generation of follow-up content. Cancelled attempts don't consume a position.
5. Owner calls `run_offline_mail_scheduler(workspace_id)` (returns count of
   simulated steps). Database derives its clock after acquiring the shared mail
   workspace lock. It checks up to 100 due rows in scheduled-time/UUID order;
   cancelled or stale jobs cannot consume quota. It records a **simulated** row
   only inside the local window, under the daily workspace cap and while
   unpaused. DST uses the database time-zone rules. Outside the window, paused
   or at the cap, jobs remain scheduled until another tick or expiry. No
   background service or periodic tick is enabled by this migration.
6. Owner/editor may call `cancel_offline_sequence_step(step_id)` to cancel a
   pending step. Inbound reply and suppression triggers cancel pending rows
   atomically with the event. New draft supersession, stale verification,
   expiry and membership epoch changes are rechecked before scheduling or
   simulating; a due stale job becomes cancelled. A restored owner or editor
   cannot revive an earlier approval or queue authorization.

### Boundaries, verification and handoff

- `agency_mail_sequence_approvals`, `agency_mail_sequence_steps` and
  `agency_mail_schedule_settings` are tenant-scoped reads under RLS; authenticated
  clients cannot set state, actor, epoch, simulation time or quota ledger rows
  directly. Only the bounded RPCs change them. Time-zone window, cap, approval
  and existing inbound mutations share the transaction lock. Draft freshness
  is checked under Member 3's lead lock and reviewer epochs.
- Simulation is terminal, idempotent and does not invoke a provider. The
  timestamp/local-day on a simulated step counts **only mock scheduler
  throughput**; do not include it in Member 5's delivery metrics. Step UUID is
  the dedupe key for simulated events. A real worker still needs independently
  reserved quota and dispatch, provider result/reconciliation and cancellation
  race tests against actual PostgreSQL and provider sandbox behavior.
- Targeted acceptance: `node --test scripts/sequence-scheduler.test.mjs`.
  Covers exact preview, sender changes, role and two-workspace isolation,
  non-mock/unknown and social refusals, future scheduling, local window,
  pause, quota/day rollover, duplicate step/tick, follow-up delay, manual
  cancellation, stale versions/source/verification, opt-outs and membership
  revocation/restoration. The deterministic clock entry point is private to
  the database owner and unavailable to ordinary authenticated users.
- No hosted migration, live provider, scheduler daemon, shared product UI,
  or automatic follow-up generation was performed. Before release, ensure
  Member 1's glob CI runs both mail suites, stage the integrated UI, connect
  only owner-controlled inboxes, and verify worker retries, ambiguous sends,
  deletion/retention and incident recovery. If anything fails, keep the
  schedule paused and real execution disabled; do not reverse suppressions.

## Phase 3 · Durable background mock worker and reconciliation

**Outcome:** the owner can rehearse queued delivery while the worker polls a
local database. Retrying, competing claims or restarting after a crash must
never create a second mock provider receipt for the same step. Unknown
outcomes must remain uncertain until authoritative reconciliation.

[The additive worker migration](../supabase/migrations/20261225124000_offline_delivery_worker.sql)
changes the meaning of a **new** scheduler `simulated` event to queue admission
only. The transaction creates exactly one `agency_mail_delivery_jobs` row per
step UUID. Historical simulated rows are deliberately **not** backfilled or
replayed. Follow-ups require the preceding position's confirmed mock receipt
and 24 hours after acceptance, plus their own current owner-approved version.
Failed/cancelled admitted positions stop the sequence; a sequence restart
policy has not been built. No live recipient or mailbox is eligible.

### Rehearse locally

From the project root with dependencies installed:

```sh
node scripts/offline-mail-worker.mjs --init-demo
node scripts/offline-mail-worker.mjs --once
node scripts/offline-mail-worker.mjs --loop
```

The first command initializes an isolated ignored PGlite directory
`.nudgelark/mail-worker-demo` with two explicitly synthetic approved steps.
It refuses to overwrite existing data. The second executes one bounded poll;
the third polls every five seconds without overlapping cycles. Stop with
Ctrl+C or SIGTERM. The fixture is marked with its migration signature: it
refuses to open a different checkout's schema or a non-fixture database. A
process lock prevents two CLI instances from opening the same fixture
simultaneously; if a crash leaves `worker.lock`, confirm the previous process
has stopped before removing that lock file. Never delete the database to clear
a lease. The demo is not the app's local shortlist database, hosted Supabase,
or a remote worker service. No URL, token, provider credentials or remote DB
connection is accepted. The synthetic Auth session mechanism is exclusively
for local rehearsal, never a production identity mechanism.

### Job state and retry protocol

- `queued` → `leased`: one claim transaction records a fresh random fencing
  token and attempt (60-second lease, maximum three claims). Expired or replaced
  tokens cannot submit or finalize. Workers check current owner scope and
  originating approval/queue epochs.
- The fake provider call is a separate committing transaction. It rechecks
  suppression, replies, exact current content, qualification, verification,
  source expiry, approval/queue epochs, pause and local sending window.
  It reserves a per-local-day attempt quota atomically under the shared
  workspace lock, conservatively counting every possible submission even
  if it fails. No refunds; replaying a token cannot reserve twice.
- The private fake provider ledger `nudge_private.mock_mail_receipts` has a
  unique step UUID/idempotency key. Acceptance creates at most one receipt,
  regardless of retries. No SMTP, HTTP, external provider or real email exists.
  The database transaction models durable fake-provider acceptance independently
  from the worker's subsequent finalization.
- Definite temporary failure or definite absence after reconciliation →
  `retry_wait` (one minute after claim 1, five minutes after claim 2).
  Permanent failure or exhausted attempts → `failed`. A deferred claim
  (pause/window/cap changed before submit) consumes a claim but no submission
  quota; the three-claim bound is intentionally conservative.
- Timeout, crash or lease expiry → `uncertain`, **never immediate retry**.
  Reconciliation asks the mock ledger using the stable step UUID. If lookup is
  unavailable, it remains uncertain and is eligible for another lookup after
  one minute; that wait does not consume another send attempt. If accepted,
  reconcile to `mock_confirmed`; if the local fake provider can definitively
  attest absence and the prior token is fenced, retry after the backoff.
  Real providers may not have authoritative absence or idempotent send APIs;
  do not port the fake-provider assumptions to Gmail/Outlook.
- Opt-out/reply/manual cancellation immediately cancels queued/retry-wait
  work. In-flight/uncertain work records cancellation intent and remains
  reconcilable. An already accepted receipt stays confirmed (historical truth);
  a definitively absent attempt becomes cancelled, not retried. Stale leads,
  reviews and revoked/restored memberships cannot submit.
- `mock_confirmed` is a confirmed **fictional acceptance**, not real delivery.
  Member 5 should use step/receipt UUIDs to deduplicate mock metrics separately;
  `agency_mail_delivery_attempts` records claim, quota day, outcome and latest
  resolution. Tenant members may read their workspace's job/attempt metadata;
  direct writes and private executor/receipt access are denied. No email
  bodies or credentials are copied to these ledgers or CLI logs.

### Release and safety gates

The [worker](../server/offline-mail-worker.mjs) runs a sequential bounded
admit/reconcile/claim/submit/finalize cycle, with a graceful polling loop.
The CLI calls the database as a local trusted executor with a synthetic owner
context. A separate scoped production worker identity, real OAuth/token
storage, provider-specific reconciliation and rate limits, secret management,
multi-session PostgreSQL load/race tests, authorized live recipient consent,
monitoring/alerts for old uncertain leases, and incident/rollback drills remain
required before a hosted worker is allowed. An unknown outcome must never be
cleared for a retry simply to unblock a sequence. Pause scheduling, stop
worker polling, preserve receipts and reconcile before restarting after an
incident; do not revert suppressions or replay historic steps. No scheduler UI,
provider adapter, classification or live sending was added here.

Acceptance is in [mail-worker.test.mjs](../scripts/mail-worker.test.mjs):
two-workspace isolation, private API refusal, competing claims and lease
fencing, accepted replay, definite retry/permanent failure/exhaustion,
timeout-accepted and timeout-absent with unavailable lookup, persisted
close/reopen crashes before/after submit, cancellation and opt-out during
uncertainty, reviewer/source staleness, quota rollover, pause before submit,
follow-up gating, polling shutdown and unique fake receipts. The previous
scheduler test now confirms mock acceptance before scheduling a follow-up.
PGlite serializes transactions; this is not a real concurrent network/provider
or multi-process PostgreSQL acceptance test.

## Phase 4 — Inbox Intelligence (offline)

The authenticated [inbox review route](../app/product/inbox/page.tsx) is at
`/product/inbox` in the existing product shell. Active owners and editors can
record a fictional reply against a synthetic lead, inspect its classification,
request an offline response suggestion and edit a version. Owners alone can
resolve possible opt-outs and approve or reject exact saved content. The page
lists up to 25 recent messages and synthetic leads; it is a bounded rehearsal
screen, not a live sync or full paginated inbox. No changes to the shared
product home screen; open the route directly after signing in. The user must
keep fixture IDs and timestamps unchanged on retries; reload for another event.

### Classification and consent

[Migration 20261225125000](../supabase/migrations/20261225125000_offline_inbox_intelligence.sql)
adds immutable body/classification records keyed to the earlier reply receipt.
The authenticated `record_offline_inbox_message(lead_id,message_id,sender,
received_at,body)` RPC verifies the workspace, exact synthetic sender and
bounded body (4,000 characters), deduplicates exact events, rejects conflicting
bodies or legacy metadata-only receipt IDs, and records classification in
one transaction. Every reply stops follow-ups through the existing receipt
and worker cancellation path. It does not lift any existing suppression.

- `positive` and `negative`: conservative explicit English intent patterns.
- `unsubscribe`: a standalone clear opt-out creates sticky email suppression
  through the existing policy trigger. Mixed intent with opt-out wording stays
  in possible-unsubscribe review instead of being treated as interest.
- `suspected_unsubscribe`: ambiguous or quoted opt-out; blocks drafting for
  the lead until a current owner records `confirm_unsubscribe` (sticky
  suppression) or `not_unsubscribe` using `review_offline_inbox_opt_out`.
  Dismissal cannot remove suppression; owner revocation invalidates dismissal.
- `out_of_office`: automatic-response pattern, no drafted response.
- `needs_review`: mixed, uncertain or unmatched language, including suspicious
  instruction-like content; owner can write a manual response when eligible.

The rule version and reason are persisted. Rules are not a multilingual or
statistical classifier; false positives and false negatives are possible.
Do not use them as verified consent, a production unsubscribe detector or a
reason to restart a sequence. All reply bodies are untrusted text; display as
plain text, never HTML, instructions or automatic actions. Never enter actual
customer messages in this fixture workflow.

### Draft and owner review contract

- `save_offline_inbox_response(message_id,previous_id,request_id,template_key,
  subject,body)` creates an immutable version with an expected previous ID
  and idempotent request UUID. The database resolves one of four vetted
  templates only for matching positive/negative intents, or accepts bounded
  explicitly human-written edits. The recipient is derived from the receipt;
  subjects cannot contain control characters. No real model call is required.
- `review_offline_inbox_response(draft_id,recipient_email,subject,body,decision)`
  compares the exact visible version and requires the current active owner
  authorization epoch. Approved content expires after at most seven days or
  the source permission earlier. Review is append-only per version; create a
  new version to change a decision. A new reply (including out-of-order
  arrivals), newer draft, revoked/restored reviewer, permission expiry,
  suppression or unresolved opt-out invalidates current approval. Only the
  latest reply for the lead is eligible. `agency_current_inbox_response_drafts`
  exposes the latest version and `review_is_current` (not send approval).
- The [proposal interface](../server/inbox-response-core.ts) defaults to an
  offline deterministic suggestion with two recipes per eligible intent.
  An explicitly enabled, budget-reserved, timeout-bounded optional model
  adapter can choose only a validated recipe from enumerated options; its
  request contains no message body, email, tenant identity or free-form prompt.
  It fails closed on unavailable budget/provider, invalid output or timeout.
  The app does not enable an adapter or use a real model, and template text
  is not described as a live AI-generated personalized reply. Reviewers may
  edit the reply. A future free-form model needs a separate threat review,
  prompt-injection and claim validation, approved data handling, provider and
  durable budget integration; recipe selection is the current narrow contract.
- Raw reply text, versions and review records have owner/editor-only RLS;
  viewers cannot read them. Direct client table writes are denied. RPCs enforce
  all policy constraints independently from the UI. Content review does not
  create an outbound job; no dispatch capability exists for these reply drafts.

### Release gates and acceptance

[Inbox tests](../scripts/inbox-intelligence.test.mjs) cover two workspaces,
owner/editor/viewer isolation, replay and collision, existing worker job
cancellation, explicit and suspected unsubscribe, positive/negative and
ambiguous categories, stale approvals, exact-content owner review, version
conflicts, source expiry, immutable state and model adapter failure paths.
These use local PGlite and mocked adapters. Production prerequisites include
approved scoped mailbox sync, durable provider event deduplication, separately
scoped OAuth/worker identity, real PostgreSQL concurrency checks, authorized
model project/budget and retention policy, evaluated opt-out/intent classifier
across languages, browser and accessibility checks, and explicit dispatch
approval/rechecks for any future reply sender. Monitor classification ambiguity,
opt-out/suppression consistency, stale review rates and sync lag in any future
pilot; stop sync and drafting on an incident, preserve suppression and receipts,
reconcile imports before resumption. No hosted migration, provider connection,
model spend, or live email for this phase.

## Phase 5 — Gmail and Outlook controlled mailbox pilot

The [mailbox connection route](../app/product/mailboxes/page.tsx) is
`/product/mailboxes`, linked from `/product/inbox`. It contains real OAuth
request/response adapters but is **disabled by default**. An operator-approved
single workspace and a separately allowlisted dedicated mailbox per provider
are required; no provider account is connected by applying a migration. The
phase adds a restricted test transport alongside (not in place of) the offline
sequence worker. No lead, sequence, or reviewed inbox-response draft is
promoted from a fictional approval to a live send. The pilot sends one fixed,
self-addressed diagnostic message, not outreach. The inbox sync reads metadata
and records only matching test markers; unrelated messages and bodies are not
persisted or passed to the classifier/model. General customer reply-body sync,
thread matching, provider-side reply approval and background network workers
are still separate release gates.

### OAuth, credentials and server boundary

- Gmail: authorization code with S256 PKCE, random one-use state (only its
  digest is stored), offline access and the metadata scope (`gmail.metadata`).
  Request `gmail.send` only when the operator and owner enable test sending.
  Profile lookup proves the exact allowlisted SMTP address. See
  [Google web OAuth](https://developers.google.com/identity/protocols/oauth2/web-server),
  [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes),
  and [Gmail history](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list).
- Outlook: delegated authorization-code S256 PKCE on Microsoft's common
  tenant endpoint, `offline_access`, `User.Read` and `Mail.ReadBasic`. Request
  `Mail.Send` only for the optional self-test. Graph's `/me` `mail` property
  must match the allowlisted SMTP address; a UPN is not accepted as a fallback.
  Uses global Microsoft Graph, not sovereign-cloud endpoints. See
  [Microsoft authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow),
  [message delta](https://learn.microsoft.com/en-us/graph/delta-query-messages),
  [immutable identifiers](https://learn.microsoft.com/en-us/graph/outlook-immutable-id),
  and [sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail).
- Authorization state expires in ten minutes, is bound to the active owner,
  authorization epoch, verified Supabase session ID, workspace, provider and
  expected mailbox; one consume precedes code exchange. Authorization/finish
  and test sending require a verified recent interactive AMR (15 minutes),
  not merely a refreshed access token. Missing/legacy AMR fails closed. An
  owner can disconnect immediately without another step-up. Sign in again and
  start over if the OAuth flow expires. The callback redirects to a fixed
  configured origin and never displays provider errors/codes/tokens.
- Token and PKCE-verifier envelopes use AES-256-GCM, random nonces and AAD
  tied to workspace/provider/connection/purpose. A versioned keyring supports
  decrypting older keys and rewrapping on refresh. Keep old keys only until
  all active ciphertext has been rewrapped or local grants disconnected.
  Do not put keys, client secrets, or capabilities in a browser, logs or Git.
- [Migration 20261225130000](../supabase/migrations/20261225130000_mailbox_pilot.sql)
  stores configurations, states, encrypted credentials, test requests and
  event ledger in `nudge_private`, with RLS and no direct authenticated reads
  or writes. The narrowly scoped `mailbox_pilot` RPC requires both an active
  owner session and a high-entropy server capability for its workspace/provider
  (database stores only SHA-256 digest). No service-role key is used. Current
  owner epoch is rechecked per operation under the existing mail lock. This
  capability is a restricted interactive pilot boundary, **not a production
  background service identity**. Verify TLS, database/API request-parameter
  redaction, platform OAuth callback query redaction, and rate controls before
  configuring credentials; a DB operator can access the encrypted vault.
- Two-minute fenced operation leases serialize sync/send/refresh. Before any
  refresh, commit `refresh_pending`; persist the newly issued token (including
  rotated refresh token) before other mailbox calls. Failure or a crash during
  refresh requires reconnect, never reuse a possibly rotated token. Restored
  owner authority cannot revive prior consent. Removing the owner clears
  local credentials without deleting historical test requests/events. Local
  disconnect clears encrypted credentials and prevents future operations but
  does not revoke the provider grant; revoke it in provider account settings.
  A request already sent cannot be recalled.

### Sync and controlled self-delivery

The [provider adapter](../server/mailbox-provider-core.ts) uses fixed HTTPS
endpoints, no redirects, bounded response reads and operation deadlines.
Gmail establishes a current history baseline when connected, processes one
history page at a time with INBOX metadata only, and retains the original
history ID while a page token is present. Outlook incrementally processes
Inbox delta pages with immutable IDs and a minimal selected property set;
it requires a terminal delta link for the initial baseline before sending.
Opaque continuation links are validated against the fixed Graph delegated
folder-delta endpoint and never logged. The server discards unrelated messages,
removed messages and nonmatching test markers. A provider-message ID/time
collision fails the whole page. Cursor and matching event inserts commit
atomically under the lease; retrying a failed page is safe. Gmail 404 or Graph
404/410 disables the connection as resync-required; no silent cursor reset
or authoritative negative reconciliation. Reconnecting explicitly starts a
new baseline; review unresolved requests first. Pilot sync is one bounded page
on an owner click, not continuous polling. A large/unsupported provider page
fails closed and needs operator intervention. HTTP errors do not auto-retry;
manual sync can retry the same cursor, not a send.

The owner reviews the exact fixed subject/body and From/To address, then
checks an explicit approval box. Both flags (environment and DB), exact
allowlisted account, current owner epoch/session, send scope, baseline,
existing workspace pause/suppression, and rolling 24-hour cap must pass.
No CC/BCC, attachments, arbitrary recipient, or edited content is accepted.
The [pilot runner](../server/mailbox-pilot-core.ts) persists a unique UUID
with state `uncertain` before one provider submit and embeds the UUID as
`X-Nudgelark-Test-Id`. A repeat UUID cannot resubmit. Unknown outcomes (including
HTTP failures) remain uncertain and block any new test request for that
workspace/provider until positive inbox observation. Gmail's send response
ID and Outlook's HTTP 202 represent **provider acceptance**, not confirmed
receipt. Sync can confirm a matching test marker from/to the self mailbox;
`inbox_observed` is an observation, not cryptographic proof of authorship or
production delivery. The event ID is unique per workspace/provider/account.
No inference from missing mail, automatic resend, or campaign metrics.
Do not add a mechanism to clear unknown sends just to bypass the cap.

### Approved model recipe adapter

[OpenAI Responses adapter](../server/inbox-openai-core.ts) is an optional
candidate provider; the operator must approve the model/project/price and
workspace explicitly. In the inbox UI, a separate owner checkbox/action
requests a model-selected suggestion. Server rechecks current synthetic
reply eligibility, exact previous version, and recent interactive sign-in.
The unchanged Member 3 `20261225075000_ai_budget.sql` migration is pinned
(byte-identical to `origin/team/ai-crm`, pending the feature merge). The
`reserve_inbox_model_recipe` RPC atomically records an idempotent request and
reserves the maximum cost against the approved UTC-month allowance; no
allowance, duplicate request or uncertain reservation means no model call.
No automatic refunds/retries. The adapter uses only the intent enum and vetted
recipe IDs with strict JSON schema, bounded output/deadline, `store:false`,
and no tools. It sends no mailbox token, address, message body, workspace ID,
or customer data. Model refusal or invalid result fails closed, and the
human can choose an offline suggestion instead. Database-approved template
content is still saved as `offline_template`, since the model selects a
recipe rather than generating text; model cost/request reservation is
tracked separately. The same immutable content-review rules still apply.
See [Responses API structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).
No provider model/project or live cost has been approved or used in this
checkpoint. Free-form personalized generation is not enabled.

### Operator setup (not executed)

1. Create dedicated owner-controlled Gmail and Outlook test accounts. Register
   OAuth web applications in Google Cloud and Microsoft Entra, enable Gmail
   API / delegated Graph permissions listed above, restrict authorized test
   users, and register exact callback URLs:
   `https://YOUR-APP/product/mailboxes/callback/gmail` and
   `https://YOUR-APP/product/mailboxes/callback/outlook` (loopback only in a
   local dev app; exact registered origin must match `NUDGELARK_SITE_URL`).
   Google restricted-scope verification and Microsoft tenant consent policies
   must be reviewed; test-mode refresh lifetime can be limited. Do not use
   real customer/employee inboxes or request broader scopes to bypass errors.
2. Obtain separate approval to apply the migrations in an isolated hosted
   test project. Do not use the existing demo/local schema for hosted data.
   Via an authorized private admin connection, provision
   `nudge_private.mailbox_pilot_config` with the approved workspace UUID,
   `provider` (`gmail` or `outlook`), canonical lowercase test mailbox email,
   SHA-256 hex digest of a separately generated random 32-byte base64url
   capability, `enabled=true`, and `send_enabled=false` initially. The unique
   provider/address constraint prevents sharing one pilot mailbox across
   workspaces. Do not expose the private table, enable legacy service role,
   or paste any secret into the repository or chat. Set `send_enabled=true`
   only after obtaining separate owner consent to the test self-send.
3. Configure the following **server-only** values in the ignored local
   environment or approved secret manager (illustrative placeholders; leave
   flags off until explicitly authorized):

   ```text
   NUDGELARK_SITE_URL=https://YOUR-APP
   NUDGELARK_MAILBOX_PILOT_ENABLED=0
   NUDGELARK_MAILBOX_PILOT_SEND_ENABLED=0
   NUDGELARK_MAILBOX_PILOT_WORKSPACE_ID=APPROVED_WORKSPACE_UUID
   NUDGELARK_MAILBOX_KEYRING={"current":"v1","keys":{"v1":"32_BYTE_RANDOM_BASE64URL_KEY"}}
   NUDGELARK_GMAIL_CLIENT_ID=REGISTERED_GOOGLE_WEB_CLIENT_ID
   NUDGELARK_GMAIL_CLIENT_SECRET=SECRET_MANAGER_VALUE
   NUDGELARK_GMAIL_PILOT_CAPABILITY=RANDOM_BASE64URL_CAPABILITY
   NUDGELARK_OUTLOOK_CLIENT_ID=REGISTERED_ENTRA_CLIENT_ID
   NUDGELARK_OUTLOOK_CLIENT_SECRET=SECRET_MANAGER_VALUE
   NUDGELARK_OUTLOOK_PILOT_CAPABILITY=DIFFERENT_RANDOM_BASE64URL_CAPABILITY
   NUDGELARK_INBOX_AI_ENABLED=0
   NUDGELARK_INBOX_AI_WORKSPACE_ID=APPROVED_WORKSPACE_UUID
   NUDGELARK_INBOX_OPENAI_API_KEY=APPROVED_PROJECT_SECRET_MANAGER_VALUE
   NUDGELARK_INBOX_OPENAI_MODEL=APPROVED_EXACT_MODEL_ID
   NUDGELARK_INBOX_AI_MAX_COST_MICROUSD=APPROVED_WORST_CASE_RESERVATION
   ```

   Capabilities and AES keys are independent 32-byte secrets. Use a trusted
   secret generator and keep the capability digest separate. Confirm model
   support for strict schema and set a conservative worst-case charge for the
   fixed input and maximum output, including current pricing; provision a
   separately approved monthly allowance in `nudge_private.ai_monthly_allowances`
   before enabling the model. A provider project-level budget/monitoring and
   billing alert remain required. Nothing here chooses a paid model or cap.
4. Once authorized, turn on read-only pilot, sign in freshly, authorize one
   dedicated mailbox and establish the sync baseline. Verify exact mailbox
   identity, scope, state replay refusal, cursor expiry, redaction, token
   rotation, revocation, workspace isolation, keyboard/mobile and callbacks.
   Then separately enable test-send scope and reconnect. Review the fixed
   self-send and test once, verify inbox marker observation and confirm the
   same request cannot submit again. Only then consider model selection.

### Test evidence and remaining gates

[Mailbox pilot test](../scripts/mailbox-pilot.test.mjs) exercises the actual
PGlite schema and injected mock HTTP responses for both providers, including
state/PKCE/verified-session binding, freshness helper, wrong account and
scope, two workspaces, owner/editor, capability refusal, encrypted context
and key rotation, token rotation and crash fencing, cursor replay and
pagination, rate error, quota/pause, acceptance versus ambiguity, duplicate
send and event protection, owner removal, disconnect, and schema-bound model
adapter failure/refusal. [Inbox tests](../scripts/inbox-intelligence.test.mjs)
add actual budget reservation/no-replay and stale context checks. All network
requests in tests are fake; no production provider response or OAuth signup
is simulated as a real connection. A real browser and controlled provider
mailboxes still need end-to-end verification. Also require multiconnection
PostgreSQL concurrency/race tests, service-scoped background identity, data
retention/deletion/export, key rotation and recovery rehearsal, audit/redaction
verification, provider-specific retry/reconciliation monitoring, and explicit
consent before any real lead-message processing. Outbound policy, source
permission, reviewed version, suppression, send limits and current manual
approval must be rechecked separately before any future campaign/reply send.

For an incident, disable both environment and DB pilot switches, stop any
future worker, revoke grants in provider accounts and rotate exposed secrets.
Prevent new calls while preserving test requests, event receipts and all
suppression. Inspect old uncertain requests and cursor lag with redacted IDs;
alert on stuck refresh leases, repeated denials, stale cursor, unusual volume
and AI reservation spikes. Reconcile positive observations before reconnect;
never interpret absence or timeout as a safe resend. Do not roll back by
replaying historical mock jobs or by deleting the uncertainty ledger.
