# Member 4 · Sequences and inbox

**Work branch** `team/mail-inbox` · **PR base** `feat/lead-engine`

## Ownership

Own milestones 6–7, outbound email and replies.

## What to do

Build offline outbox/inbox first, then Gmail and Outlook adapters with scoped OAuth. Support time zones, schedules, daily caps, exact-version human approval, suppression, unsubscribe, reconciliation, reply sync, classification and response drafts.

## Done when

Edits invalidate approvals. Retries never double-send. Opt-outs block dispatch. Any reply stops follow-ups. Duplicate and out-of-order inbound events are handled. Test live delivery only with owner-controlled inboxes.

## Handoffs

Use member 3’s draft contract and member 2’s eligibility fields. Supply delivery, reply and suppression events to member 5.

## How to deliver

1. Check out `team/mail-inbox` and read `AGENTS.md` and `docs/PLAN.md` on that branch. The working product and milestone plan are on `feat/lead-engine`.
2. Keep changes within your workstream. Coordinate shared screens, contracts and migrations before editing. Reuse Nudgelark’s brand and existing UI.
3. Use labeled mocks for missing credentials. Keep secrets out of Git. Ask before spending, deploying or deleting data. Use licensed or authorized sources and keep social channels manual.
4. Run relevant tests, record evidence and remaining gaps in `docs/PLAN.md`, commit, push and open a PR against `feat/lead-engine`.
