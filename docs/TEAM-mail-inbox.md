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
