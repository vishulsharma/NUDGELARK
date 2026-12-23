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

- The prototype uses synthetic fixtures and simulated delivery. Do not connect personal accounts, import real leads, send outreach or deploy as part of demo work.
- Enforce permissions in server code and tenant isolation in storage. Never trust a workspace ID, approval or role supplied by the model or browser.
- Keep secrets out of client bundles, prompts, fixtures, logs and Git. Use placeholders in examples.
- AI output is a proposal. Only a separately authorized executor may perform external actions. A draft approval in the prototype never authorizes real delivery.
- Do not add a provider, paid dependency or wider permission without documenting the need, data shared and failure mode.

## Current checks

Follow the setup and verification commands in [README.md](README.md). Build before running Playwright. Inspect changed Markdown and resolve all relative links.
