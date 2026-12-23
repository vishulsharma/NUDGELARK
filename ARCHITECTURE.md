# Proposed architecture

Start with one application and a separate delivery worker only when live delivery is needed. Discovery, matching and drafting are modules with explicit inputs. They do not need independent services.

## Milestone 1

The Next.js App Router serves / and /dashboard. The [workspace](app/dashboard/workspace.tsx) owns in-memory state for [17 views](app/dashboard/navigation.tsx). [Simulation records](app/dashboard/model.ts) and [opportunities](app/dashboard/opportunities.ts) are synthetic. The [agency editor](app/dashboard/intelligence.tsx) supplies locally verified examples for [lead review](app/dashboard/review.tsx).

The [approval queue](app/dashboard/approvals.tsx) holds draft snapshots keyed by type, record and version. Editing business data increments the workspace revision. Pending snapshots from earlier revisions require return for edits. Approving a pitch adds a company and the synthetic contact or a placeholder to [Sales](app/dashboard/sales.tsx). A current approved pitch unlocks a simulated campaign. Drafts have no delivery adapter, background job or stored credentials.

[Reporting](app/dashboard/insights.ts) derives both Overview and Analytics from the same 32 scored records, ratings and in-memory CRM state. Historical campaign outcomes are separate fixtures. [Saved monitors](app/dashboard/monitors.tsx) evaluate the same records synchronously without network requests or background jobs. Session events carry a company key, category, timestamp and short description. Matching relies on unique synthetic company names. Production storage would require tenant-scoped immutable IDs.

[Agent runs and inbox threads](app/dashboard/sections.tsx) are preset. No identity, database or real tenant isolation exists. Reset remounts the session.

## Planned production path

| Component | Responsibility | Boundary |
| --- | --- | --- |
| Browser | Display evidence and collect decisions | No secrets or authority to grant roles |
| Server API | Authenticate and resolve workspace membership | Deny missing or inactive membership |
| Postgres via Supabase | Store tenant data and enforce row policies | Do not use privileged credentials for normal user queries |
| Model adapter | Provide minimal approved context and validate structured output | No mailbox tokens or direct tool execution |
| Policy service | Check role, consent rules, suppression, approval and budget | Reject unknown actions and unavailable checks |
| Worker and provider adapter | Execute authorized jobs and reconcile results | Only this adapter can access sending credentials |

## Core records

Users join workspaces through memberships. Each business profile, portfolio item, opportunity, draft version, approval, conversation, suppression, delivery job and audit event belongs to one workspace. Use tenant-scoped foreign keys to prevent cross-workspace references. Scope search indexes, caches, file paths and background jobs the same way.

Keep source, capture time, permitted use and expiry with each opportunity. Store observed facts separately from model estimates. Retain only data required for the stated purpose.

## Delivery lifecycle

1. A reviewer sees the exact sender, recipient, channel, subject, body and attachments. Approval binds these fields, workspace, draft version, reviewer and expiry.
2. In one transaction, verify permissions and insert a uniquely keyed delivery job. Changes invalidate approval. Repeated clicks return the existing job.
3. Immediately before dispatch, recheck membership, policy, suppression, replies, quota and the pause switch. Reject a stale job. Record the decision.
4. Use provider idempotency where supported. An ambiguous timeout moves to reconciliation. Never blindly repeat a possibly successful send.
5. Verify inbound event authenticity and deduplicate events. A reply pauses follow-ups. An opt-out suppresses future outreach and cancels pending jobs.

See [AI_POLICY.md](AI_POLICY.md) for decisions and [THREAT_MODEL.md](THREAT_MODEL.md) for acceptance tests.
