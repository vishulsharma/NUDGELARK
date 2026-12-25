# Working in Nudgelark

These instructions apply to this project and its subdirectories. Read [README.md](README.md) and [ROADMAP.md](ROADMAP.md) first. Preserve unrelated edits and check the current Git status before changing files.

## Development cycle

1. State the user outcome and a testable acceptance criterion. Identify the workspace, actor, data and external effects involved.
2. Check [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [AI_POLICY.md](AI_POLICY.md) and [THREAT_MODEL.md](THREAT_MODEL.md). Update affected assumptions or risks with the change.
3. Implement the smallest complete workflow. Keep provider integrations separate from UI and model code.
4. Test success, refusal and failure paths. For access changes include a second workspace. For jobs test retries, cancellation and stale permissions. For UI changes check keyboard navigation and narrow screens.
5. Run the relevant checks defined by the project. Report exact commands, outcomes, skipped checks and residual risks. Never claim a control exists solely because it is documented.
6. Record release checks, monitoring and rollback steps before deploying a live feature.

## Project boundaries

- Build the authenticated SaaS in the existing product workspace. Reuse Nudgelark screens and keep the demo as a fixture. Use only authorized customer data and licensed providers. Clearly label mocks. Test delivery only with owner-controlled inboxes. Ask before spending money, deploying, or deleting data.
- Enforce permissions in server code and tenant isolation in storage. Never trust a workspace ID, approval or role supplied by the model or browser.
- Keep secrets out of client bundles, prompts, fixtures, logs and Git. Use placeholders in examples.
- AI output is a proposal. Only a separately authorized executor may perform external actions. Require a human to approve the exact message before sending. Recheck suppression, unsubscribe, reply state and limits at dispatch. LinkedIn and X are draft-only manual channels.
- Do not add a provider, paid dependency or wider permission without documenting the need, data shared and failure mode.

## Current checks

Follow the setup and verification commands in [README.md](README.md). Build before running Playwright. Inspect changed Markdown and resolve all relative links.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
