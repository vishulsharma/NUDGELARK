# Nudgelark production plan

This plan covers the real `/product` path. The 17-module `/dashboard` and local `/workspace` remain prototypes. The current real product is a private agency workspace for manually recording and reviewing opportunities. The build target is one complete flow: permitted discovery, evidence-backed matching, durable CRM, approved drafting, controlled sending and reply handling. Those later steps are not live yet.

## Pilot outcome and measure

An agency owner should be able to bring a permitted brief into a private workspace, record why it is or is not relevant, and review the team's decisions without exposing another agency's records. The first measured outcome is **reviewed opportunity relevance**: opportunities marked relevant divided by all opportunities explicitly rated by that agency. Count each opportunity once using its latest rating; report the numerator and denominator alongside the percentage. Never infer demand or conversion from synthetic demo scores.

The initial customer segment is Indian web and marketing agencies with 2–20 staff. A narrower Shopify or web agency cohort is a candidate for the first pilot, not a validated market. The ₹999 offer, 70% relevance target, ten founder interviews, five pilot agencies, and three paying pilots are decision hypotheses from the roadmap, not observed results.

## Immediate build sequence

| Order | Outcome | Acceptance check |
| --- | --- | --- |
| 1 | Complete sign-in and profile save | The owner confirms the email in the same browser as `/product`, creates a workspace, saves a profile, reloads and sees it. A denied or expired link shows a clear error. |
| 2 | Record relevance feedback | An editor can mark an opportunity relevant or not relevant with a reason. A viewer cannot change it. Each agency sees its own counts and reasons only. |
| 3 | Rehearse account deletion and recovery | The database now preserves an editor's opportunities when that user is removed; verify the full hosted deletion flow and immediate revocation. Define and test owner deletion, workspace deletion, retention, export, backup and restore before real customer data at scale. |
| 4 | Recruit pilot agencies | Interview ten founders about recent briefs, triage time, evidence and approval steps. Invite five to a two-week pilot using only sources they are allowed to use. Ask for an actual ₹999 commitment before claiming willingness to pay. |
| 5 | Evaluate AI assistance | Only after source rights, retention and pilot baseline exist, compare grounded draft quality and cost against the manual workflow. Keep human approval before any external action. |

## Team workstreams

- **Research and strategy:** interview guide, customer evidence, segment and pricing decisions; keep assumptions separate from observations.
- **Growth and SEO:** founder-led recruitment and accurate public copy; avoid automated outreach or claims about features that exist only in the demo.
- **UI/UX and frontend:** make the real workspace discoverable, accessible and usable on narrow screens; preserve user input across form errors.
- **Backend and database:** authenticated actions, tenant policies, audit, relevance records and deletion behavior.
- **Security and debugging:** review privileges, auth, revocation, source permission and failure paths; investigate hosted errors with logs.
- **QA and DevOps:** run reproducible checks, maintain CI and release gates, and document monitoring and rollback before any launch.
- **CTO/orchestration:** prioritize work from evidence, integrate nonconflicting changes, verify hosted schema and keep deployment and outreach gated by tested behavior.

## Current release gates

- Supabase accepted confirmation email requests, but browser callback and signed-in actions are not yet verified.
- The profile timestamp now comes from a database trigger; its authenticated save path still needs browser verification. Opportunity creator references can be cleared on user deletion, but owner deletion behavior is still undefined.
- Backup restoration, deletion, retention and abuse controls remain untested. Do not invite real customers or publish launch claims until the applicable gates pass.
- The `feat/lead-engine` branch is pushed to GitHub at `82bc2d6`. The [Verify run](https://github.com/vishulsharma/NUDGELARK/actions/runs/51587731955) passed on that commit. No merge or public deployment is recorded.
