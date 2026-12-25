# Delivery roadmap

[The SaaS delivery plan](docs/PLAN.md) is the current implementation order. This document records the prototype and earlier product milestones.

Milestone 1 is implemented locally. Milestones 2–6 remain open. Founder validation is pending.

## 1. Local agency demo

- [x] Scaffold the TypeScript application and document reproducible setup, lint, build and test commands.
- [x] Create a landing page and sample agency profile with three fictional opportunities covering a good fit, a poor fit and missing information.
- [x] Show matching evidence, portfolio selection and an editable pitch. Support discard, simulated approval and reset.
- [x] Verify keyboard and mobile use. Confirm that no real message, account access or provider call occurs.

Prototype 2.0 expands the local demo to 17 modules, including business onboarding, portfolio verification, signal filters, approval history and connected sales records. Live services, authentication and founder validation remain in later milestones.

**Exit test** — A founder can explain why a lead fits, correct a draft and see the simulated decision without credentials.

Prototype 2.1 adds agency capacity, multiple customer profiles, three explained scores, evidence ranking, manually scanned monitors, buyer research, account timelines and a shared review report. These are local validation tools. No interviews, live data collection or customer payments are implied.

Prototype 2.1.1 extends the existing 17 modules with bulk lead review, deduplicated lists, competitor monitors on a demo clock, multistep campaigns, agent settings and run history, actionable notifications, versioned knowledge and scoped approvals. CRM editing supports multiple contacts and deals per account, stable relationships, stage dragging and weighted forecasts. Analytics tracks unique leads through wins. Local Git checkpoints and desktop and mobile regression tests support rollback and review. Production permissions, durable storage and external execution remain future work.

## 2. Validate demand

- [ ] Interview 10 agency founders and invite five to evaluate sample matches.
- [ ] Measure relevance as accepted matches divided by all reviewed matches. Record counts and rejection reasons per agency.
- [ ] Test the proposed ₹999 pilot offer. Treat 70% relevance and three paying pilots as decision targets, not forecasts. Revisit the segment if results fall short.

## 3. Isolate workspaces

2.2 alpha starts with a separate, local shortlist. Two synthetic agencies exercise server sessions, membership checks, PostgreSQL row policies and audit events. Next verify Supabase Auth and migration compatibility in an isolated environment, then extend protected storage to CRM records. Founder validation remains open.

The real product path now lives at `/product`: email sign-in through Supabase, atomic agency creation, a tenant-scoped profile, manually entered opportunities with review status and current relevance rating, workspace counts, and an owner-only audit trail for mutations. Its migrations are applied to the Nudgelark project in Mumbai. Local isolation tests and hosted privilege checks cover the database boundary. The project owner configured the local Auth redirect. Supabase accepted email sign-in requests, but end-to-end sign-in and the signed-in rating UI remain unverified. Source permissions are recorded from the user but not independently verified. Automated discovery, matching, CRM and delivery are still open.

- [ ] Add authentication, membership checks, storage policies and audit events.
- [ ] Test two workspaces, revoked roles, data deletion and backup restoration.

## 4. Build the core lead engine

- [ ] Add an agency-approved source registry, provenance, deduplication and controlled ingestion. Verify source rights before enabling any live fetch.
- [ ] Add evidence-backed matching using the agency profile and verified portfolio. Minimize provider context, enforce spend limits and compare quality with the local baseline under [AI_POLICY.md](AI_POLICY.md).
- [ ] Persist tenant-scoped companies, contacts, opportunities, stages and activity in the real product. Test cross-workspace references and deletion.

## 5. Complete the approved outreach loop

- [ ] Add versioned drafts and explicit approval binding before dispatch. Start sending with test inboxes only; verify credentials, opt-outs, duplicate prevention and emergency shutdown.
- [ ] Ingest authenticated replies, pause follow-ups and reconcile uncertain sends before retrying.
- [ ] Run all relevant [THREAT_MODEL.md](THREAT_MODEL.md) cases and rehearse [SECURITY.md](SECURITY.md) incident response.
- [ ] Review applicable provider rules and outreach obligations before enabling any live recipients.

## 6. Pilot and expand

Pilot one complete discovery-to-reply workflow with permitted sources. Expand source types, AI agents, CRM views, campaigns, billing and channels individually based on observed relevance, decision time, return use, unit economics and a tested rollback path.
