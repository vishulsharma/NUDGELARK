# Member 5 · Analytics and billing

**Work branch** `team/analytics-billing` · **PR base** `feat/lead-engine`

## Ownership

Own milestone 8, reporting, plan limits and billing sandbox.

## What to do

Build a tenant funnel from intake, match review, approvals, delivery and replies. Show denominators and time windows. Add usage and entitlements, sandbox billing, signed webhook processing and cancellation handling.

## Done when

Metrics reconcile against fixtures. Duplicate billing events are harmless, cancellation updates entitlements, and each workspace can see only its own analytics and billing. Sandbox checks cover payment failure and cancellation.

## Handoffs

Use member 4’s event contracts and members 2–3’s intake and review events. Agree plan caps and release review with member 1.

## How to deliver

1. Check out `team/analytics-billing` and read `AGENTS.md` and `docs/PLAN.md` on that branch. The working product and milestone plan are on `feat/lead-engine`.
2. Keep changes within your workstream. Coordinate shared screens, contracts and migrations before editing. Reuse Nudgelark’s brand and existing UI.
3. Use labeled mocks for missing credentials. Keep secrets out of Git. Ask before spending, deploying or deleting data. Use licensed or authorized sources and keep social channels manual.
4. Run relevant tests, record evidence and remaining gaps in `docs/PLAN.md`, commit, push and open a PR against `feat/lead-engine`.
