# Nudgelark

Nudgelark helps small agencies spot requests for work, decide which ones fit their portfolio and prepare a reply for review.

**Status** — Nudgelark 2.1 runs locally with Next.js, TypeScript and Tailwind CSS. The 17-module dashboard uses 32 fictional opportunities. All matching runs locally and every decision is simulated.

## Start here

Open the folder containing this README as the Codex project root. Read [AGENTS.md](AGENTS.md) before making changes. See [ROADMAP.md](ROADMAP.md) for milestones.

## Run locally

Use Node.js 24 and pnpm 11.25.0. The browser suite requires Microsoft Edge. From the project root in PowerShell run

```powershell
$env:NEXT_TELEMETRY_DISABLED="1"
pnpm.cmd install --frozen-lockfile --ignore-scripts
pnpm.cmd dev
```

Open [the local demo](http://127.0.0.1:3000). Stop the server with Ctrl+C before building. No environment file, login or API key is needed. The initial install and the optional audit use the package registry.

## Check a change

```powershell
pnpm.cmd peers check
pnpm.cmd audit
pnpm.cmd lint
pnpm.cmd typecheck
pnpm.cmd build
pnpm.cmd test
```

The suite starts the production build on 127.0.0.1 port 3147. It runs at 1440 × 960 and 375 × 812 and saves screenshots in test-results. Run `pnpm.cmd start` after a build for a manual preview on port 3000. Use fictional text only.

## Explore the dashboard

Choose Open dashboard from the landing page or open [the local dashboard](http://127.0.0.1:3000/dashboard). The desktop sidebar can collapse. On smaller screens open the menu and press Escape to close it.

Use Ctrl+K or Cmd+K to find a module, opportunity or customer. Select a group heading to collapse it. The bell opens pending reviews.

| Group | View | Try it locally |
| --- | --- | --- |
| Workspace | Overview | Explore the score distribution, ranked recommendations, local activity and historical campaign totals. |
| Workspace | Discover Leads | Filter, rank, tag and save opportunities. Review evidence and submit a pitch or discard with a reason. |
| Workspace | Buying Signals | Save and pause monitors and filter synthetic events by request, hiring, funding or launch. |
| Workspace | AI Agents | Run a preset example. Each simulation consumes one demo credit. |
| Workspace | Campaigns | After pitch approval, select the company and submit a simulated two-step sequence. |
| Workspace | Unified Inbox | Edit and submit a reply. Cove Supply has opted out. |
| Sales | Contacts | Search people and open the related company. |
| Sales | Companies | Inspect an account and open or create a deal. |
| Sales | Deals | Move a deal between five stages and check the open pipeline. |
| Sales | Meetings | Plan, revise and cancel simulated 30-minute slots in India Standard Time. |
| Sales | Analytics | Track lead relevance and rejection reasons independently of historical campaign performance. |
| Intelligence | Business Brain | Edit agency details, services, budget and preferences. |
| Intelligence | Portfolio | Add or edit work samples. Mark verified examples eligible for matching. |
| Intelligence | Knowledge Base | Manage short reference answers for pitches. |
| Management | Approval Center | Review a specific pitch, campaign or reply. Simulate approval or request edits with feedback. |
| Management | Integrations | Inspect permission descriptions. All seven services stay disconnected. |
| Management | Settings | Change the simulated credit limit, pause agent runs and approvals or check session activity. |

Use fictional text only. Historical totals are independent of local decisions. Submitted drafts, saved records, decisions and deal stages survive navigation within the dashboard. Save forms before switching sections. Reset demo or reload to clear the workspace.

## Prototype 2.1 review

1. In Business Brain, compare the general profile to Shopify retailers or build a customer profile. Add industries, countries, buyer roles, team size, budget and terms to exclude. Select Use profile to apply it. Exact criteria are comma-separated. Blank criteria are unrestricted.
2. In Portfolio, add industry, keywords and an outcome. Verify edited examples before using them. Changing intelligence refreshes draft suggestions and invalidates earlier approvals. Copy any manual work you want to retain before changing the profile.
3. In Buying Signals, create a monitor and run a scan against the fictional set. The preview responds to filters. A scan compares the matching IDs with the previous scan. Changing target profiles starts a new comparison. Monitors are manual and only exist in the current tab.
4. In Discover Leads, inspect buyer information, source, age, score explanations, unknowns and ranked evidence. Select Relevant or Not relevant to record feedback separately from pitch approval. Ratings count once per opportunity for the agency name and active customer profile definition. Updating a rating replaces its previous value.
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

The first audience is Indian web and marketing agencies with 2–20 staff. This is a hypothesis for customer interviews. Brand clearance, pricing and demand remain open.
