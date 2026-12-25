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
