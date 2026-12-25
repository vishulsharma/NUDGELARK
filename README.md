# Nudgelark

Nudgelark is building an AI outbound workspace for B2B agencies. The authenticated product handles opportunity review while the outbound workflow is being implemented. See [the SaaS delivery plan](docs/PLAN.md) for milestones, checks, credentials and costs.

**Status** — Nudgelark 2.2 alpha includes a separate local workspace. The 2.1.1 demo runs locally with Next.js, TypeScript and Tailwind CSS. The 17-module dashboard uses 32 fictional opportunities. All matching runs locally and every decision is simulated.

## Integration status

See the [pilot gap matrix and recovery guide](docs/INTEGRATION.md) for the current branch. Use the authenticated product for customer profiles, permitted CSV leads, manual service reviews, draft review, CRM and current lead outcomes. The offline shortlist and offline inbox use fictional records. Check [the plan](docs/PLAN.md) for the local verification commands. External integrations require separate approval.

## Real product foundation

`/product` is the first production path. It uses Supabase email sign-in, an authenticated agency workspace, a private agency profile, and manually entered opportunities. Team members with edit access can record a brief, its source reference and permission basis, change its review status, and give one current relevance rating with a fixed rejection reason. The workspace shows relevant and rated counts; database triggers record changes in an owner-only activity log without copying brief or profile text. Failed opportunity saves keep entered values. This path stores user-entered information in Supabase. It does not fetch sources, run AI or send outreach. The `/dashboard` and `/workspace` routes remain local prototypes.

The production migrations in `supabase/migrations` were applied to the Nudgelark Supabase project (`nipgmxkvfahiatqpefav`, Mumbai). The schema under `supabase/local` belongs only to the prototype and must not be pushed to the hosted project. The Cloud workspace has an ignored `.env.local` with the project URL, publishable key and local site URL. Other environments need these variables:

```text
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
NUDGELARK_SITE_URL=http://127.0.0.1:3000
```

The project owner configured Supabase Auth's site URL as `http://127.0.0.1:3000` and allowed `http://127.0.0.1:3000/product/auth/callback` as a redirect URL. The browser callback remains unverified. Replace the site URL with the exact deployed origin when hosting and allow its `/product/auth/callback` path. Configure an email provider and rate limits before opening sign-in to the public. Do not put a service role key in this app or environment. The publishable key is intended for the browser; database row policies enforce access.

Start the app and visit `/product`. Enter an email, open its one-time link, create the agency, save the profile, then add and rate an opportunity from a source you may use. The permission basis is a user attestation, not a platform verification. Owners can inspect the 20 most recent activity events. To check database isolation locally run `pnpm test:product-db`. Supabase has accepted email requests, but the callback, signed-in rating flow, data deletion, retention and backup behavior must be verified before launch.

## Start here

The signed-in product includes an **Offline discovery shortlist**. Save a service and a signal age to run a fixture scan automatically while the workspace is open. Use **Send to lead review** to save a labeled mock lead and its evidence. See the [delivery plan](docs/PLAN.md#automatic-offline-shortlist) for scope and verification.

Open the folder containing this README as the Codex project root. Read [AGENTS.md](AGENTS.md) before making changes. See [ROADMAP.md](ROADMAP.md) for milestones.

## Run locally

Use Node.js 24 and pnpm 11.25.0. The browser suite requires Microsoft Edge. From the project root in PowerShell run

```powershell
$env:NEXT_TELEMETRY_DISABLED="1"
pnpm.cmd install --frozen-lockfile --ignore-scripts
pnpm.cmd dev
```

Open [the local demo](http://127.0.0.1:3000). Stop the server with Ctrl+C before building. No environment file, login or API key is needed. The initial install and the optional audit use the package registry.

## 2.2 alpha · protected shortlist

Open [Secure workspace](http://127.0.0.1:3000/workspace) on the local preview. In a second terminal in this project run `pnpm.cmd access north`. Paste the one-time code into the local sign-in screen within five minutes. Sign out and repeat with `west` for another agency or `viewer` for read-only access to Studio North. Keep the codes private. Anyone with project filesystem access can issue these local test codes.

Save a fictional lead and reload to check persistence. Only the shortlist and its activity use the embedded PostgreSQL database under .nudgelark/pg. Run one server at a time. Restarting the server ends sessions. The public demo and its Reset button cannot change the protected shortlist. The protected page requires the 127.0.0.1 address.

## Check a change

```powershell
pnpm.cmd peers check
pnpm.cmd audit
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd test:db
pnpm.cmd test:product-db
pnpm.cmd build
pnpm.cmd test
```

The suite starts the production build on 127.0.0.1 port 3147. It runs at 1440 × 960 and 375 × 812 and saves screenshots in test-results. Run `pnpm.cmd start` after a build for a manual preview on port 3000. Use fictional text only.

## Explore the dashboard

Choose Open dashboard from the landing page or open [the local dashboard](http://127.0.0.1:3000/dashboard). The desktop sidebar can collapse. On smaller screens open the menu and press Escape to close it.

Use Ctrl+K or Cmd+K to find a module, opportunity or customer. Select a group heading to collapse it. The bell lists pending reviews, returned pitches, fresh signals, unread replies and the next unrated lead. Select a task to open its source.

| Group | View | Try it locally |
| --- | --- | --- |
| Workspace | Overview | Explore the score distribution, ranked recommendations, local activity and historical campaign totals. |
| Workspace | Discover Leads | Use Table view to sort, filter, bulk save and build named lists with duplicate checks. Review evidence and submit a pitch or discard with a reason. |
| Workspace | Buying Signals | Filter synthetic events, choose a competitor and advance the demo clock to trigger scheduled scans. |
| Workspace | AI Agents | Enable agents, set run limits, simulate refusals and inspect execution history. |
| Workspace | Campaigns | After pitch approval, choose an audience, reorder follow-ups, set delays and conditions, then submit the sequence for review. |
| Workspace | Unified Inbox | Edit and submit a reply. Cove Supply has opted out. |
| Sales | Contacts | Add and edit people and open their company. |
| Sales | Companies | Create and edit companies with multiple contacts and deals. |
| Sales | Deals | Drag cards or use stage selectors. Compare open value with the probability-weighted forecast. |
| Sales | Meetings | Plan, revise and cancel simulated 30-minute slots in India Standard Time. |
| Sales | Analytics | Inspect the unique-lead funnel and track lead relevance and rejection reasons independently of historical campaign performance. |
| Intelligence | Business Brain | Edit agency details, services, budget and preferences. |
| Intelligence | Portfolio | Add or edit work samples. Mark verified examples eligible for matching. |
| Intelligence | Knowledge Base | Filter by category, cite sources and inspect version history. |
| Management | Approval Center | Review a specific pitch, campaign or reply. Simulate approval or request edits with feedback. |
| Management | Integrations | Inspect permission descriptions. All seven services stay disconnected. |
| Management | Settings | Change the simulated credit limit, pause agent runs and approvals or check session activity. |

Use fictional text only. Historical totals are independent of local decisions. Submitted drafts, saved records, decisions and deal stages survive navigation within the dashboard. Save forms before switching sections. Reset demo or reload to clear the workspace.

## Prototype 2.1.1 review

1. In Business Brain, compare the general profile to Shopify retailers or build a customer profile. Add industries, countries, buyer roles, team size, budget and terms to exclude. Select Use profile to apply it. Exact criteria are comma-separated. Blank criteria are unrestricted.
2. In Portfolio, add industry, keywords and an outcome. Verify edited examples before using them. Changes to the selected evidence or targeting context require fresh review. Expand the previous draft before editing a replacement. Unrelated edits leave the approval intact.
3. In Buying Signals, create a monitor and run a scan against the fictional set. The preview responds to filters. A scan compares the matching IDs with the previous scan. Changing target profiles starts a new comparison. Time advances only when requested. Monitors disappear on reload.
4. In Discover Leads, inspect buyer information, source, age, score explanations, unknowns and ranked evidence. Select Relevant or Not relevant to record feedback separately from pitch approval. Ratings count once per opportunity per customer profile ID across edits. Updating a rating replaces its previous value.
5. In Analytics, compare the rating counts and rejection reasons. Choose Review next lead to evaluate another brief. Relevance is accepted matches divided by reviewed matches. Unrated leads are excluded. A dash indicates no ratings. The 70% target is a hypothesis. These synthetic exercises cannot validate actual demand.
6. After simulated approval, open Companies to inspect the activity timeline. Filter by event type or change the order. Only events for the selected company appear. Local event history disappears on reset or reload.

## First demo

Imagine a buyer asks for a Shopify redesign within three weeks. An agency has a related portfolio project but hasn't confirmed capacity. The demo should show why the project fits, flag the unknown schedule and suggest a question about launch timing. In Buying Signals open Mango & Co., select a verified sample and submit a pitch. Simulate approval in Approval Center. Open the new company, add a deal, then open Campaigns to plan a follow-up. Nothing leaves the demo.

Use invented examples throughout. No external calls or real recipients are needed.

## Project guide

| Question | Document |
| --- | --- |
| How should Codex work here? | [AGENTS.md](AGENTS.md) |
| Where are permissions enforced? | [ARCHITECTURE.md](ARCHITECTURE.md) |
| How do we handle credentials and incidents? | [SECURITY.md](SECURITY.md) |
| What can go wrong and how do we test it? | [THREAT_MODEL.md](THREAT_MODEL.md) |
| What may the AI do? | [AI_POLICY.md](AI_POLICY.md) |
| What ships first? | [ROADMAP.md](ROADMAP.md) |
| What is the current production sequence? | [PRODUCTION_PLAN.md](PRODUCTION_PLAN.md) |
| What blocks a pilot release? | [PRODUCT_RELEASE.md](PRODUCT_RELEASE.md) |
| How will founders evaluate the pilot? | [PILOT_PLAYBOOK.md](PILOT_PLAYBOOK.md) |

The first audience is Indian web and marketing agencies with 2–20 staff. This is a hypothesis for customer interviews. Brand clearance, pricing and demand remain open.

### Offline authenticated AI/CRM browser checks

After a production build, run `pnpm exec playwright test --config=playwright.ai-crm.config.ts`.
The suite uses synthetic sign-in identities, a loopback Auth/REST fixture and
the actual migrations in an in-memory PGlite database. It does not contact
Supabase, send mail or use a paid model. Microsoft Edge is the default; set
`NUDGELARK_BROWSER_PATH` to an installed Chromium executable to use Chromium.
