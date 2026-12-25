# Security and incident response

The local demo binds to loopback. [Response headers](next.config.ts) restrict framing, form submissions and resource origins. Inline scripts and styles remain enabled for framework rendering. Development allows script evaluation. Never expose this build to real customer data. Browser state can be altered by the viewer and confers no authority. Settings can pause simulated agent runs and approvals and cap example runs. These browser controls and the recent activity list are demonstration features. They cannot enforce authorization or serve as a production audit log. Integration panels expose descriptions without credential inputs. The opt-out example is a UI demonstration. A live implementation still requires server-enforced suppression. Signal scans are local and run on demand or when the simulated clock advances. No scheduler persists outside the page. Opt-outs block affected approvals, including dependent campaigns. Article citations are plain text and never fetched. The simulation pause blocks scans, agent runs and approvals. Company activity descriptions omit message contents and meeting notes. Rating groups are local UI filters without identity enforcement. The production controls below and public reporting channel remain planned.

## Local 2.2 boundary

The separate `/product` path uses Supabase email authentication and row policies for the agency profile and manually entered opportunities. Its publishable key is not privileged. Server actions derive the account from `getUser`; the create-workspace function derives the owner from `auth.uid()`. Relevance updates require an active owner or editor in that workspace; clients cannot set rating actor or timestamp. A database constraint limits ratings and reason codes, including null states. Database triggers record mutations in an owner-only audit table in the same transaction. Events contain IDs, status and rating labels rather than brief or profile text. Removing a team member clears their opportunity creator and rating actor references and preserves the shared record; audit actor IDs remain under owner-only access. The current audit table is deleted with its workspace; owner deletion, retention, export and deletion policy remain to be defined before launch. Source text is displayed as plain text and never treated as instructions or sent to a model. Product setup still needs hosted checks for email abuse limits, HTTPS, backup and restore, deletion, retention, and revocation before launch. There are no external lead or delivery integrations in this path.

Only the isolated shortlist uses server checks. The local operator can mint five-minute access codes for synthetic accounts. Code filenames and in-memory session keys use SHA-256 digests. Sessions last 30 minutes, with HttpOnly, SameSite Strict cookies scoped to the local API. HTTP loopback lacks TLS and Secure cookies. Do not use other untrusted services on the same host. Mutations check the origin and a session-specific value. Database policies limit reads and writes and prevent ordinary users from modifying audit rows. The filesystem owner retains full control. Protect the ignored .nudgelark directory. Unused expired code files can remain on disk but are rejected on redemption.

Before any live use replace the local issuer, add abuse controls, enforce HTTPS and secure cookies, separate migration privileges and verify backup, deletion, retention and revocation procedures.

## Access model

- Owners manage membership, integrations, exports and billing. Require fresh authentication for sensitive changes.
- Admins manage assigned campaigns and review drafts. They cannot grant themselves ownership.
- Sales members work on assigned opportunities and prepare drafts. Sending requires a separate reviewer permission.
- Use separate service identities for analysis and delivery. Record the owner, scope, expiry and revocation method for each. Grant short-lived access where supported. No agent may issue credentials or modify roles.

## Before connecting real accounts

Use minimum OAuth scopes, encrypted token storage and separate environments. Keep provider credentials server-side. Test rotation, revocation and disconnect. Verify webhook signatures and reject replayed events. If MCP is introduced, approve each tool explicitly, validate token audience and prohibit token passthrough.

Apply row-level policies to all tenant tables. Test reads, writes, exports and background processing with two workspaces. Encrypt stored data and connections. Define retention and deletion schedules for each data type, including backups. Test restoration in isolation.

Record actor, workspace, action, resource ID, policy version, decision, timestamp and correlation ID in access-controlled audit logs. Exclude raw emails, prompt contents and secrets. Alert on repeated denials, abnormal send volume and budget spikes.

## Suspected incident

1. Report privately to the project owner using time, affected workspace ID, event IDs and redacted evidence. Do not post customer data publicly.
2. Pause affected jobs, isolate the integration and revoke exposed credentials. Preserve restricted evidence.
3. Assess affected records, recipients and time window. Review applicable notification obligations with the responsible owner.
4. Fix the cause, add a regression test and reconcile pending deliveries before controlled restart. Document impact and follow-up owners.

Publish a monitored private reporting address before public beta. See [THREAT_MODEL.md](THREAT_MODEL.md).


## Member 3 local approval and cost controls

The private allowance and reservation ledger is not accessible for direct
client reads or writes. Reservations derive the actor from the signed-in
session and require active owner/editor membership in the target workspace.
No cap is configured automatically; failed or ambiguous requests retain the
reservation. Only approved operator actions may create or change allowances.
The product does not currently execute a live provider. Content-only draft
approvals are invalidated permanently when the reviewer's membership epoch
changes; historical decisions are retained. Hosted concurrency, billing
reconciliation and a separately authorized dispatch identity remain open.

## Changes to buyer and business evidence

Only an active owner or editor may record buyer needs. A matching service is eligible for internal review only. Evidence expiry and permission checks do not prove accuracy or consent. Changing profile facts or the saved ICP rotates the workspace draft context. Existing unbound proposals need regeneration and owner review. Cancelled jobs stay cancelled and ambiguous outcomes require reconciliation. See [release gates and recovery](docs/INTEGRATION.md).
