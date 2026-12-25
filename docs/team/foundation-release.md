# Member 1 · CTO and release

**Work branch** `team/foundation-release` · **PR base** `feat/lead-engine`

## Ownership

Own milestone 1 plus integration, shared navigation, release gates and pilot readiness.

## What to do

Audit current CI and migrations; test Supabase login on the intended origin, membership revocation and two-tenant access. Coordinate migration ordering and shared /product changes. Review the other four PRs, verify integrated CI, and document monitoring, rollback, deletion/export and backup recovery before requesting deployment approval.

## Done when

Prove sign-in, sign-out and expired-link handling with test accounts; prove tenant isolation and revocation; record deployment/rollback and CI evidence.

## Handoffs

Receives reviewed PRs from members 2–5. Supplies authenticated workspace and role contracts to all.

## How to deliver

1. Check out `team/foundation-release` and read `AGENTS.md` and `docs/PLAN.md` on that branch. The working product and milestone plan are on `feat/lead-engine`.
2. Keep changes within your workstream. Coordinate shared screens, contracts and migrations before editing. Reuse Nudgelark’s brand and existing UI.
3. Use labeled mocks for missing credentials. Keep secrets out of Git. Ask before spending, deploying or deleting data. Use licensed or authorized sources and keep social channels manual.
4. Run relevant tests, record evidence and remaining gaps in `docs/PLAN.md`, commit, push and open a PR against `feat/lead-engine`.
