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
