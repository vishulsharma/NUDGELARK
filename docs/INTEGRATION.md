# Production integration checkpoint

The local integration branch starts at `feat/lead-engine` (`e39f399`) and fast-forwards to the existing combined tree `c7fb2e4`. Git ancestry includes the discovery branch at `f240e7e`, AI/CRM at `fd47568`, mail at `e3ce56b` and analytics assignment at `e583e2d`. The AI/CRM branch has additional work beyond the closed PR #4 head `882ff09`. Review new changes against the combined tree. Reapplying the older PRs would repeat work.

## Pilot gap matrix

| Area | Implemented and exercised locally | Real service status | Missing or unverified |
| --- | --- | --- | --- |
| Identity and profile | Passwordless callback, membership, owner/editor/viewer policies, agency profile and CSV-derived ICP | Supabase client exists. Hosted sessions unverified here | Invitations, admin and delegated reviewer, recovery drill, full business context and knowledge management |
| Discovery | Authorized CSV/manual input, local source registry, fixture scans, expiry and tenant deduplication | No lead or verification provider connected | Licensed source, verification, unattended worker, pagination and resumable ingestion, confirmed mirror identity across feeds |
| Buyer requests | Versioned service evidence for manual and registered-source opportunities, current service match and qualified deal gate | Based on team attestations | No automatic buyer confirmation. CSV leads have their own review model and lack the service lifecycle |
| Qualification | Deterministic explanations, immutable proposals, membership and business context invalidation, budget refusal | No model called | Approved provider and caps, editable outbound proposals, portfolio grounding, calibration |
| Mail | Synthetic sequences, leases, replies, opt-outs and reviewed response drafts | Gmail and Outlook pilot code exists. OAuth and inbox delivery unverified | No prospect delivery, general reply sync, continuous worker, signed webhook or multiconnection race validation |
| CRM and reporting | Durable stages, eligible CSV cohort, current owner approval, active signal groupings and wins | Local PostgreSQL only for this run | Contact ownership, task management, payments, meetings, campaign attribution and delivery reporting |
| Operations | Isolation tests and disposable PGlite snapshot restoration | No staging changes or billing account | Hosted recovery, data export/deletion lifecycle, retention, redacted monitoring, plan entitlements, billing sandbox and webhook replay |

## Review procedure

1. Follow [local setup](../README.md#run-locally) in a clean checkout without provider credentials. Use `/product` for authenticated work. The other two workspaces are prototypes. Run the suites in [the plan](PLAN.md) after building. The dedicated browser configurations both require exclusive access to loopback ports 3148 and 3149.
2. On a manual or registered-source opportunity, open **Buyer needs**. Record each service with its own state, one evidence reference, a UTC observation and an expiry within 30 days of that observation. Renewals replace the whole snapshot. An omitted or uncertain service cannot inherit an old open decision. A qualified opportunity needs current open work before a new deal can be added. Existing deals remain historical records.
3. In **Lead outcomes**, compare current CSV leads with active source permission. One company can have multiple lead records. One lead can contribute to multiple signal groups. Counts reflect the current state and can fall as permissions expire. An approval covers content only. Missing delivery and payment data stays unavailable.
4. A material agency profile or ICP change invalidates imported-lead versions. Generate a fresh version and review it again. Never resubmit an uncertain job to recover an old approval.

## Owner gates and release procedure

- First approve an isolated staging project and the intended HTTPS origin. Configure only the publishable key, URL and site origin described in [the README](../README.md). Allow the exact callback path. Keep all server credentials in an ignored environment or approved secret manager. Never share keys in an issue, screenshot or chat.
- Before hosted migrations, obtain separate approval. Compare the migration ledger against every timestamp in `supabase/migrations`. Never apply `supabase/local`. Pause dispatch and workers, verify a restorable backup, then rehearse the ordered migrations with synthetic accounts. The service gate applies to new deals. Existing drafts lack a context binding and require regeneration. Pending mock jobs may be cancelled. Preserve receipts and investigate ambiguous outcomes individually.
- Verify fresh and expired magic links, sign-out, direct API denial, role changes, simultaneous sessions, two isolated tenants, restore, deletion and retention on staging. Monitor rejected stale reviews, denied cross-workspace access, job states and missing analytics without logging messages, addresses, secrets or raw evidence. Treat cross-tenant disclosure or unapproved execution as a release blocker.
- Request separate approval for one licensed lead source and one verifier, including fields, permitted purpose, retention, quotas and price ceiling. TheirStack and Hunter remain disconnected. Obtain an approved model project, prompt version, test budget and per-workspace cap before enabling model requests. Verify actual cost reconciliation.
- Follow the [controlled mailbox setup](TEAM-mail-inbox.md) for approved dedicated test inboxes only. Confirm exact recipient and version, stop switches, caps, replay, opt-out and uncertain delivery before considering wider access. Billing requires a separately authorized sandbox with signed events, duplicate and cancellation tests.
- On failure stop workers and disable outbound access. Preserve evidence, job records and cancellation state. Roll back the app to the previous reviewed build only if it remains compatible with the new gates. Prefer a reviewed forward database fix. Rehearse restoration separately before any destructive recovery. Obtain explicit owner approval before merging to main, deploying, charging or contacting anyone.
