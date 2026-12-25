# Proposed architecture

Start with one application and a separate delivery worker only when live delivery is needed. Discovery, matching and drafting are modules with explicit inputs. They do not need independent services.

## Milestone 1

The Next.js App Router serves / and /dashboard. The [workspace](app/dashboard/workspace.tsx) owns in-memory state for [17 views](app/dashboard/navigation.tsx). [Simulation records](app/dashboard/model.ts) and [opportunities](app/dashboard/opportunities.ts) are synthetic. The [agency editor](app/dashboard/intelligence.tsx) supplies locally verified examples for [lead review](app/dashboard/review.tsx).

The [approval queue](app/dashboard/approvals.tsx) holds draft snapshots keyed by type, record and version. [Dependency checks](app/dashboard/dependencies.ts) compare the targeting context, selected work and cited article versions. A campaign references the exact approved pitch IDs. Stale pending snapshots must be returned. The dashboard derives the task list and [funnel](app/dashboard/funnel.tsx) from local records. Approving a pitch adds a company and the synthetic contact or a placeholder to [Sales](app/dashboard/sales.tsx). A current approved pitch unlocks a simulated campaign. Drafts have no delivery adapter, background job or stored credentials.

[Reporting](app/dashboard/insights.ts) derives both Overview and Analytics from the same 32 scored records, ratings and in-memory CRM state. Historical campaign outcomes are separate fixtures. [Saved monitors](app/dashboard/monitors.tsx) evaluate the same records synchronously without network requests or background jobs. Session events carry a company key, category, timestamp and short description. Seed company IDs retain their original fixture keys. Approved leads use source IDs and new records use UUIDs. Contacts, deals and meetings reference the company ID across renames. Campaign audience labels come from immutable lead fixtures. Production storage would require tenant-scoped immutable IDs.

[Agent runs](app/dashboard/automation.tsx) and [inbox threads](app/dashboard/sections.tsx) are preset. The public demo has no identity or database. Reset remounts its session.

## 2.2 alpha

The [local API](app/api/workspace/route.ts) handles a separate protected shortlist. A short-lived opaque session identifies a fictional user. The [store](server/local.ts) starts embedded PostgreSQL with PGlite and supplies a local auth.uid() fixture. Each user transaction switches to the authenticated role, sets the actor locally and requires one active membership. The [local schema](supabase/local/workspace.sql) defines policies and a transactionally coupled audit trigger. The process owns the database for bootstrapping. It must never be exposed to untrusted clients. Only lead fixture IDs are persisted in the shortlist.

The local prototype migration runs once during initial database creation. Future changes to that local store require a migration runner. The separate `/product` migrations have been applied to hosted Supabase, but Auth callback and pooled production behavior are not yet verified in a browser. Prototype browser tests use an isolated in-memory database and a separate code directory.

## Offline discovery in the product workspace

The [discovery migration](supabase/migrations/20261225122000_offline_discovery.sql) stores one versioned brief and its synthetic suggestions per workspace. A due scan uses the authenticated editor's membership and locks the brief for the transaction. A human accepts a current suggestion to create or reuse a mock lead and link its synthetic signal. Downstream review reads the existing lead and signal tables. The browser checks due times while the page is open. An unattended scheduler is pending.

## Planned production path

The implemented production path is `/product`. Supabase Auth supplies the identity, server actions validate the session with `getUser`, and public-schema workspace, membership, profile, opportunity and audit tables enforce tenant access through row policies. A private-schema security-definer function creates the workspace, owner membership and empty profile in one transaction. The user cannot supply the owner ID or edit membership through the app. Opportunity actions derive one active workspace from the session and the database checks it again. Each opportunity stores its latest relevance rating and a fixed reason code when marked not relevant. Database triggers set the rating actor and timestamp and insert workspace, profile, opportunity and rating audit events in the mutation transaction; clients have no audit write privilege and only active owners can read events. Audit rows store IDs, status/rating labels and timestamps, not source text or profile content. A recorded source permission basis is a user attestation. This path does not use the prototype's local code issuer or database.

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

## Member 3 · Local qualification and CRM

Imported lead scoring is deterministic and tenant-scoped. The model adapter
contract is optional and disabled. A private database ledger atomically
reserves worst-case costs against an operator-approved UTC-month allowance for
an active workspace editor or owner; the server adapter fails closed. No
allowance is created by the migration. Draft proposals are immutable database
versions with owner content-review metadata bound to the reviewer's membership
epoch; they are not delivery approvals.
See [the AI/CRM handoff](docs/AI-CRM-HANDOFF.md) for the exact boundaries,
migration and Member 4 integration contract.

## Authenticated buyer review

The [service review migration](supabase/migrations/20261225131000_service_opportunities.sql) stores one immutable snapshot per opportunity revision. The newest snapshot alone supplies open services for matching. A database trigger rechecks source, role, qualification and current open work before a manual opportunity enters CRM. CSV leads use a separate review path. The [outcomes query](supabase/migrations/20261225132000_product_outcomes.sql) computes counts for the signed-in member through caller row policies in one database statement.
