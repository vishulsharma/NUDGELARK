import { ServiceReview, readServiceReviews } from "./service-review";
import { LeadBrowser } from "./lead-browser";
import { Outcomes } from "./outcomes";
import Link from "next/link";
import { productClient, productConfigured } from "../../server/product";
import { matchLead } from "../../server/lead-matching";
import { buildQualification } from "../../server/lead-qualification-core";
import { createAgency, reviewOpportunity, sendSignIn, setSourceEnabled, signOut } from "./actions";
import DealHandoffForm from "./deal-handoff-form";
import { DiscoveryPanel } from "./discovery-panel";
import IcpWorkbench from "./icp-workbench";
import ImportForm from "./import-form";
import LeadImportWorkbench from "./lead-import-workbench";
import LeadCrmReview, { DealStageForm } from "./lead-crm-review";
import MatchReview from "./match-review";
import OpportunityForm from "./opportunity-form";
import ProfileForm from "./profile-form";
import QualificationReview from "./qualification-review";
import RatingForm from "./rating-form";
import SignalForm from "./signal-form";
import SourceForm from "./source-form";
import { sourceExpired, sourceStatusAsOf } from "./source-status";
import "./product.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Agency workspace | Nudgelark",
  description: "Private agency workspace for recording and reviewing permitted project opportunities.",
  robots: { index: false, follow: false },
};

const notices: Record<string, string> = {
  "discovery-saved": "Discovery brief saved.",
  "discovery-accepted": "Synthetic lead and signal saved for review. Email verification is unknown.",
  "discovery-invalid": "Check the discovery brief and try again.",
  "discovery-error": "Discovery could not complete. Reload to check your access and the signal’s freshness.",
  "icp-saved": "Customer profile saved.",
  "signal-saved": "Signal recorded.",
  "signal-invalid": "Check the signal fields. Use an observation time in the past and a future expiry.",
  "signal-duplicate": "That source item is already recorded.",
  "signal-error": "The signal could not be recorded. Check lead access and source expiry.",
  configure: "Set the Supabase and site URL environment variables to enable this workspace.",
  email: "Enter a valid email address.",
  "mail-error": "We could not send a sign-in link. Try again shortly.",
  "mail-rate-limit": "Too many sign-in links were requested. Use the most recent email already sent, or wait before requesting another.",
  "check-email": "Check your inbox for a one-time email from Supabase Auth. First-time sign-ins may be titled “Confirm your email address.” Open the link in this browser.",
  "link-invalid": "This sign-in link is invalid or expired. Request another one.",
  "sign-in": "Sign in to continue.",
  "agency-name": "Enter an agency name between 2 and 100 characters.",
  "agency-error": "We could not create the agency workspace.",
  "agency-created": "Agency workspace created.",
  "profile-invalid": "Check the profile fields and budget amount.",
  "access-denied": "Your account cannot edit this workspace.",
  "save-error": "The profile could not be saved. Try again.",
  saved: "Profile saved.",
  "lead-invalid": "Check the opportunity details and confirm you may use the source.",
  "lead-error": "The opportunity could not be saved. Try again.",
  "lead-saved": "Opportunity saved for review.",
  "review-invalid": "Choose a valid review status.",
  "review-error": "The review status could not be updated.",
  "review-saved": "Review status updated.",
  "rating-invalid": "Choose a relevance rating and a reason when it is not relevant.",
  "rating-error": "The relevance rating could not be saved. Try again.",
  "rating-saved": "Relevance rating saved.",
  "source-saved": "Source registered. Review it below, then enable it before importing.",
  "source-updated": "Source availability updated.",
  "source-error": "The source could not be updated. Reload and try again.",
  "source-invalid": "The source change was invalid or no longer permitted.",
  "source-expired": "This source's permission has expired. Register a new source after renewing permission.",
  "import-saved": "Opportunity imported with its source record.",
  "deal-saved": "Qualified opportunity added to your workspace CRM.",
  "deal-invalid": "The CRM handoff was invalid. Reload and try again.",
  "deal-error": "The CRM handoff could not be completed. Reload and try again.",
  "lead-review-saved": "Lead review saved.",
  "lead-review-error": "Lead review could not be saved. Check evidence permission and your access.",
  "lead-deal-saved": "Qualified imported lead added to CRM.",
  "lead-deal-error": "Lead could not be handed off. Check its review and source permission.",
  "deal-stage-saved": "Deal stage saved.",
  "deal-stage-error": "Deal stage could not be changed.",
  "draft-created": "A new immutable draft proposal was created.",
  "draft-error": "Draft could not be created. Check qualification and source permission.",
  "draft-reviewed": "Draft content decision saved. No sending is authorized.",
  "draft-review-error": "Draft review could not be saved. Check that this version is current and eligible.",
};

const auditLabels: Record<string, string> = {
  "workspace.created": "Workspace created",
  "profile.updated": "Agency profile updated",
  "opportunity.created": "Opportunity added",
  "opportunity.reviewed": "Opportunity review changed",
  "opportunity.rated": "Opportunity relevance rated",
  "deal.created": "Qualified lead added to CRM",
  "deal.stage_changed": "CRM deal stage changed",
  "lead.reviewed": "Imported lead reviewed",
  "draft.created": "Draft proposal created",
  "draft.reviewed": "Draft content reviewed",
};

export default async function Product({ searchParams }: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const notice = (await searchParams).notice;
  const client = await productClient();
  const { data: auth } = client ? await client.auth.getUser() : { data: { user: null } };
  const user = auth.user;
  const { data: memberships, error: membershipError } = user && client
    ? await client.from("agency_memberships")
        .select("workspace_id, role")
        .eq("user_id", user.id).eq("active", true)
    : { data: null, error: null };
  const member = memberships?.length === 1 ? memberships[0] : null;
  const { data: hasWorkspace, error: workspaceCheckError } = user && client &&
    !membershipError && memberships?.length === 0
    ? await client.rpc("account_has_workspace")
    : { data: null, error: null };
  const membershipUnavailable = Boolean(user && (
    membershipError || !Array.isArray(memberships) || memberships.length > 1 ||
    (memberships.length === 0 &&
      (workspaceCheckError || typeof hasWorkspace !== "boolean"))));
  const accessRemoved = memberships?.length === 0 && hasWorkspace === true;
  const { data: workspace } = member && client
    ? await client.from("agency_workspaces").select("name").eq("id", member.workspace_id).single()
    : { data: null };
  const { data: customerIcp, error: customerIcpError } = member && client && member.role !== "viewer"
    ? await client.from("agency_icps")
      .select("workspace_id, name, industries, regions, services, size_bands, sample_size, source_evidence, source_imported_at")
      .eq("workspace_id", member.workspace_id).maybeSingle()
    : { data: null, error: null };
  const sourceAsOf = await sourceStatusAsOf();
  const asOf = new Date(sourceAsOf).toISOString();
  const { data: importedLeads, error: importedLeadsError } = member && client
    ? await client.from("agency_leads")
      .select("workspace_id, id, company, domain, service, brief, mock, verification_status, verification_checked_at, permission_expires_at, source_reference")
      .eq("workspace_id", member.workspace_id).gt("permission_expires_at", asOf)
      .order("created_at", { ascending: false }).limit(25)
    : { data: null, error: null };
  const { data: signals, error: signalsError } = member && client && importedLeads?.length
    ? await client.from("agency_signals")
      .select("workspace_id, lead_id, id, headline, signal_kind, evidence_reference, observed_at, mock, expires_at, permission_expires_at")
      .eq("workspace_id", member.workspace_id).in("lead_id", importedLeads.map((lead) => lead.id)).gt("expires_at", asOf)
      .gt("permission_expires_at", asOf).lte("observed_at", asOf).order("observed_at", { ascending: false }).limit(25)
    : { data: null, error: null };
  const visibleSignals = signals?.filter((signal) => importedLeads?.some((lead) => lead.id === signal.lead_id && lead.mock === signal.mock)) ?? [];
  const { data: profile, error: profileError } = member && client
    ? await client.from("agency_profiles")
        .select("workspace_id, services, target_customers, minimum_budget_inr")
        .eq("workspace_id", member.workspace_id).single()
    : { data: null, error: null };
  const qualificationEntries = member && client && member.role !== "viewer" &&
      !importedLeadsError && !customerIcpError && !profileError && profile
    ? await Promise.all((importedLeads ?? []).map(async (lead) => {
      const { data: activeSignals, error } = await client.from("agency_signals")
        .select("workspace_id, lead_id, id, signal_kind, headline, evidence_reference, mock, observed_at, expires_at, permission_expires_at")
        .eq("workspace_id", member.workspace_id).eq("lead_id", lead.id)
        .eq("mock", lead.mock).gt("expires_at", asOf).gt("permission_expires_at", asOf)
        .lte("observed_at", asOf).order("observed_at", { ascending: false }).limit(25);
      return [lead.id, error ? null : buildQualification({
        workspace_id: member.workspace_id, profile, icp: customerIcp, lead,
        signals: activeSignals ?? [], asOf: sourceAsOf,
      })] as const;
    }))
    : [];
  const qualifications = new Map(qualificationEntries);
  const { data: sources, error: sourcesError } = member && client
    ? await client.from("agency_sources")
        .select("id, label, kind, permission_evidence, permission_expires_at, enabled, created_at")
        .eq("workspace_id", member.workspace_id)
        .order("created_at", { ascending: false })
    : { data: null, error: null };
  const sourceLabels = new Map(sources?.map((source) => [source.id, source.label]) ?? []);
  const importableSources = sources?.filter((source) =>
    source.enabled && !sourceExpired(source.permission_expires_at, sourceAsOf)) ?? [];
  const { data: opportunities, error: opportunitiesError } = member && client
    ? await client.from("agency_opportunities")
        .select("id, company, title, service, brief, source_reference, permission_basis, source_id, external_item_id, imported_at, status, relevance, rejection_reason, rated_at, captured_at")
        .eq("workspace_id", member.workspace_id)
        .order("captured_at", { ascending: false }).limit(50)
    : { data: null, error: null };
  const { data: deals, error: dealsError } = member && client && opportunities?.length
    ? await client.from("agency_deals")
        .select("id, opportunity_id, stage, created_at")
        .eq("workspace_id", member.workspace_id)
        .in("opportunity_id", opportunities.map((lead) => lead.id))
    : { data: null, error: null };
  const dealsByOpportunity = new Map(deals?.map((deal) => [deal.opportunity_id, deal]) ?? []);
  const [leadReviewsResult, leadDealsResult, draftsResult] = member && client && importedLeads?.length
    ? await Promise.all([
        client.from("agency_lead_reviews").select("lead_id, status, reviewed_at")
          .eq("workspace_id", member.workspace_id).in("lead_id", importedLeads.map((lead) => lead.id)),
        client.from("agency_deals").select("id, lead_id, stage, created_at")
          .eq("workspace_id", member.workspace_id).in("lead_id", importedLeads.map((lead) => lead.id)),
        client.from("agency_current_drafts")
          .select("id, lead_id, channel, version, style, recipient_email, recipient_label, verification_status, subject, body, evidence, permission_expires_at, mock, created_at, review_decision, reviewed_at, review_expires_at, review_is_current, context_is_current")
          .eq("workspace_id", member.workspace_id).in("lead_id", importedLeads.map((lead) => lead.id)),
      ])
    : [{ data: null, error: null }, { data: null, error: null }, { data: null, error: null }];
  const leadReviewsById = new Map(leadReviewsResult.data?.map((review) => [review.lead_id, review]));
  const dealsByLead = new Map(leadDealsResult.data?.map((deal) => [deal.lead_id, deal]));
  const draftsByLead = Map.groupBy(draftsResult.data ?? [], (draft) => draft.lead_id);
  const leadCrmUnavailable = Boolean(leadReviewsResult.error || leadDealsResult.error || draftsResult.error);
  const { data: pipelineDeals, error: pipelineError } = member && client
    ? await client.from("agency_deals").select("id, lead_id, opportunity_id, stage, created_at")
        .eq("workspace_id", member.workspace_id).order("created_at", { ascending: false }).limit(100)
    : { data: null, error: null };
  const pipelineLeadIds = pipelineDeals?.flatMap((deal) => deal.lead_id ? [deal.lead_id] : []) ?? [];
  const pipelineOpportunityIds = pipelineDeals?.flatMap((deal) => deal.opportunity_id ? [deal.opportunity_id] : []) ?? [];
  const [pipelineLeadNames, pipelineOpportunityNames] = member && client
    ? await Promise.all([
        pipelineLeadIds.length
          ? client.from("agency_leads").select("id, company").eq("workspace_id", member.workspace_id)
              .in("id", pipelineLeadIds).gt("permission_expires_at", asOf)
          : Promise.resolve({ data: null, error: null }),
        pipelineOpportunityIds.length
          ? client.from("agency_opportunities").select("id, company, title").eq("workspace_id", member.workspace_id)
              .in("id", pipelineOpportunityIds)
          : Promise.resolve({ data: null, error: null }),
      ])
    : [{ data: null, error: null }, { data: null, error: null }];
  const pipelineNames = new Map([
    ...(pipelineLeadNames.data ?? []).map((lead) => [lead.id, lead.company] as const),
    ...(pipelineOpportunityNames.data ?? []).map((lead) => [lead.id, `${lead.company}: ${lead.title}`] as const),
  ]);
  const serviceReviews = opportunities?.length
    ? await readServiceReviews(opportunities.map(lead => lead.id))
    : new Map<string, never>();
  const matchesByOpportunity = new Map(await Promise.all((opportunities ?? []).map(async lead => {
    const services = serviceReviews.get(lead.id)?.openServices ?? [];
    const matches = profile && !profileError && lead.status !== "archived"
      ? await Promise.all(services.map(service => matchLead({
          profile: { services: profile.services, target_customers: profile.target_customers },
          opportunity: { id: lead.id, company: lead.company, title: lead.title, service, brief: lead.brief },
        })))
      : [];
    return [lead.id, matches] as const;
  })));
  const [reviewedResult, relevantResult] = member && client
    ? await Promise.all([
        client.from("agency_opportunities").select("id", { count: "exact", head: true })
          .eq("workspace_id", member.workspace_id).not("relevance", "is", null),
        client.from("agency_opportunities").select("id", { count: "exact", head: true })
          .eq("workspace_id", member.workspace_id).eq("relevance", "relevant"),
      ])
    : [{ count: null, error: null }, { count: null, error: null }];
  const { data: auditEvents, error: auditError } = member?.role === "owner" && client
    ? await client.from("agency_audit_events")
        .select("id, actor_id, action, previous_status, next_status, previous_relevance, next_relevance, next_rejection_reason, occurred_at")
        .eq("workspace_id", member.workspace_id)
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false }).limit(20)
    : { data: null, error: null };
  return (
    <main className="product-shell">
      <header className="product-header">
        <Link href="/">Nudgelark</Link>
        <span>Agency workspace</span>
      </header>
      <div className="product-content">
        <div className="product-intro">
          <p className="product-kicker">Nudgelark · Sales workspace</p>
          <h1>{workspace?.name ?? "Start your agency workspace"}</h1>
          <p>Keep your agency profile and opportunities in a private workspace. Add opportunities from sources you are allowed to use, then review them with your team.</p>
        </div>
        {notice && typeof notice === "string" && Object.hasOwn(notices, notice) && <p className="product-notice" role="status">{notices[notice]}</p>}
        {!productConfigured() ? (
          <section className="product-card"><h2>Configuration needed</h2>
            <p>Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and NUDGELARK_SITE_URL on the server. Apply the product migration before signing in.</p>
          </section>
        ) : !user ? (
          <section className="product-card"><h2>Sign in</h2>
            <p>We will email a one-time link. For a new account, the message may be titled “Confirm your email address.” Open it in this browser.</p>
            {notice === "check-email" ? (
              <p>Check your inbox and spam folder. To request a new link later, <Link href="/product">return to sign in</Link>.</p>
            ) : (
              <form action={sendSignIn}>
                <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
                <button type="submit">Send sign-in link</button>
              </form>
            )}
          </section>
        ) : (
          <>
            <div className="product-identity"><span>Signed in as {user.email}</span><form action={signOut}><button type="submit">Sign out</button></form></div>
            {membershipUnavailable ? (
              <section className="product-card"><h2>Workspace unavailable</h2>
                <p role="alert">We could not check your workspace access. Reload this page to retry. If this continues, contact support.</p>
              </section>
            ) : accessRemoved ? (
              <section className="product-card"><h2>Workspace access removed</h2>
                <p role="alert">Your access to this agency was removed. Sign out or ask the agency owner for access.</p>
              </section>
            ) : !member ? (
              <section className="product-card"><h2>Create your agency</h2>
                <p>Your account will own this workspace.</p>
                <form action={createAgency}>
                  <label>Agency name<input name="name" minLength={2} maxLength={100} required /></label>
                  <button type="submit">Create workspace</button>
                </form>
              </section>
            ) : (
              <>
                <nav className="product-navigation" aria-label="Workspace sections">
                  <a href="#profile">Business profile</a>
                  <a href="#offline-discovery">Discovery</a>
                  <a href="#lead-review">Lead review</a>
                  <a href="#opportunities">Opportunities</a>
                  <a href="#crm-pipeline">CRM</a>
                  {member.role !== "viewer" && <Link href="/product/inbox">Offline inbox</Link>}
                  {member.role === "owner" && <Link href="/product/mailboxes">Mailbox setup</Link>}
                </nav>
                <Outcomes />
                <div id="profile" />
                {profileError || !profile ? (
                  <section className="product-card"><h2>Agency profile unavailable</h2>
                    <p role="alert">We could not load your saved agency profile. Reload this page to retry before editing it.</p>
                  </section>
                ) : <section className="product-card"><h2>Agency profile</h2>
                  <p>These details are saved for your workspace. They are not shared with prospects.</p>
                  {member.role === "viewer" ? (
                    <dl className="product-profile-readonly">
                      <div><dt>Services</dt><dd>{profile?.services || "Not set"}</dd></div>
                      <div><dt>Target customers</dt><dd>{profile?.target_customers || "Not set"}</dd></div>
                      <div><dt>Minimum project budget</dt><dd>₹{new Intl.NumberFormat("en-IN").format(profile?.minimum_budget_inr ?? 0)}</dd></div>
                    </dl>
                  ) : (
                    <ProfileForm key={member.workspace_id} services={profile.services}
                      targetCustomers={profile.target_customers}
                      minimumBudget={profile.minimum_budget_inr} />
                  )}
                </section>}
                {member.role !== "viewer" && (customerIcpError
                  ? <section className="product-card"><h2>Customer profile unavailable</h2><p role="alert">Reload to retry.</p></section>
                  : <IcpWorkbench key={member.workspace_id} saved={customerIcp} />)}
                {member.role !== "viewer" && <LeadImportWorkbench key={member.workspace_id} />}
                {client && <DiscoveryPanel client={client} workspaceId={member.workspace_id} canEdit={member.role !== "viewer"} asOf={asOf} />}
                <section id="lead-review" className="product-card">
                  <h2>Recent imported leads</h2>
                  <p>Review up to 25 active leads against the agency profile, customer ICP and recent cited signals. Qualification and CRM handoff are separate human decisions.</p>
                  {importedLeadsError ? <p role="alert">Leads could not be loaded. Reload to retry.</p>
                    : importedLeads?.length ? <LeadBrowser key={importedLeads.map(lead => lead.id).join(",")} rows={importedLeads.map(lead => ({
                      id: lead.id, company: lead.company, domain: lead.domain ?? "", service: lead.service ?? "",
                      status: leadReviewsById.get(lead.id)?.status ?? "new",
                      score: qualifications.get(lead.id)?.baseline.score ?? null,
                      card: <>
                        <p>{lead.company} ({lead.domain}) · {lead.service} · {lead.mock
                          ? "Mock verification" : "Email verification"}: {lead.verification_status}</p>
                        <p>Last email check · {lead.verification_checked_at ? new Date(lead.verification_checked_at).toLocaleDateString("en-IN") : "Unknown"} · Outreach disabled</p>
                        {member.role !== "viewer" && (qualifications.get(lead.id)
                          ? <QualificationReview qualification={qualifications.get(lead.id)!} mock={lead.mock} />
                          : <p role="alert">Qualification evidence could not be loaded. Reload to retry.</p>)}
                        <LeadCrmReview lead={lead} review={leadReviewsById.get(lead.id) ?? null}
                          deal={dealsByLead.get(lead.id) ?? null} drafts={draftsByLead.get(lead.id) ?? []}
                          role={member.role} asOf={asOf}
                          unavailable={leadCrmUnavailable || (member.role !== "viewer" && !qualifications.get(lead.id))} />
                      </>
                    }))} /> : <p>No leads imported yet.</p>}
                </section>
                <section className="product-card">
                  <h2>Company signals</h2>
                  {member.role !== "viewer" && !importedLeadsError &&
                    <SignalForm leads={importedLeads?.filter((lead) => !lead.mock) ?? []} />}
                  {signalsError ? <p role="alert">Signals could not be loaded. Reload to retry.</p>
                    : visibleSignals.length ? <ul>{visibleSignals.map((signal) => (
                      <li key={signal.id}>{signal.mock && "Synthetic · "}{signal.signal_kind}: {signal.headline}
                        <p>Evidence: {signal.evidence_reference}</p>
                        <time dateTime={signal.observed_at}>{new Date(signal.observed_at).toLocaleDateString("en-IN")}</time>
                      </li>
                    ))}</ul> : <p>No active signals.</p>}
                </section>
                {member.role === "owner" && (
                  <section className="product-card"><h2>Register an agency source</h2>
                    <p>Record a source your agency controls or is authorized to use. Registration does not connect to the source or fetch any items.</p>
                    <SourceForm />
                  </section>
                )}
                <section className="product-card"><h2>Agency sources</h2>
                  <p>Imports require an enabled source with unexpired permission. Permission evidence is a team attestation.</p>
                  {sourcesError && <p role="alert">Sources could not be loaded. Reload to retry.</p>}
                  {!sourcesError && !sources?.length && <p>No sources registered yet.</p>}
                  <div className="product-leads">
                    {sources?.map((source) => {
                      const expired = sourceExpired(source.permission_expires_at, sourceAsOf);
                      return <article key={source.id}>
                        <div className="product-lead-head"><strong>{source.label}</strong><span>{expired ? "Expired" : source.enabled ? "Enabled" : "Disabled"}</span></div>
                        <p>{source.kind === "agency_inbound" ? "Agency inbound requests" : "Authorized agency export"} · Permission valid through {new Date(source.permission_expires_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>
                        <details><summary>Permission evidence</summary><p>{source.permission_evidence}</p></details>
                        {member.role === "owner" && (
                          <form action={setSourceEnabled}>
                            <input type="hidden" name="id" value={source.id} />
                            <input type="hidden" name="enabled" value={source.enabled ? "no" : "yes"} />
                            <button type="submit" disabled={expired && !source.enabled} aria-label={`${source.enabled ? "Disable" : "Enable"} ${source.label}`}>
                              {source.enabled ? "Disable source" : "Enable source"}
                            </button>
                          </form>
                        )}
                        {expired && <p>Permission expired. Register a new source after renewing it.</p>}
                      </article>;
                    })}
                  </div>
                </section>
                {member.role !== "viewer" && (
                  <section className="product-card"><h2>Add an opportunity</h2>
                    <p>Record a brief you received or have permission to evaluate. No source is fetched and nothing is sent.</p>
                    <OpportunityForm />
                  </section>
                )}
                {member.role !== "viewer" && (
                  <section className="product-card"><h2>Import a source item</h2>
                    <p>Paste one item from a registered agency source. The source item ID is used to detect duplicates. No URL or source is fetched.</p>
                    {sourcesError ? <p role="alert">Sources could not be loaded. Reload before importing.</p>
                      : <ImportForm sources={importableSources} />}
                  </section>
                )}
                <section id="opportunities" className="product-card"><h2>Opportunities</h2>
                  <p>Showing the 50 most recent entries. Briefs and source references are shown as entered by your team.</p>
                  {!reviewedResult.error && !relevantResult.error && (
                    <p><strong>{relevantResult.count ?? 0} relevant</strong> of {reviewedResult.count ?? 0} rated opportunities across this workspace{reviewedResult.count ? ` (${Math.round(100 * (relevantResult.count ?? 0) / reviewedResult.count)}%)` : ""}. Unrated entries are excluded.</p>
                  )}
                  {(reviewedResult.error || relevantResult.error) && <p role="alert">Rating counts could not be loaded.</p>}
                  {opportunitiesError && <p role="alert">Opportunities could not be loaded. Reload to retry.</p>}
                  {dealsError && <p role="alert">CRM deals could not be loaded. Reload before handing off a qualified lead.</p>}
                  {!opportunitiesError && !opportunities?.length && <p>No opportunities recorded yet.</p>}
                  <div className="product-leads">
                    {opportunities?.map((lead) => (
                      <article key={lead.id}>
                        <div className="product-lead-head"><div><strong>{lead.company}</strong><h3>{lead.title}</h3></div><span>{lead.status}</span></div>
                        <p>{lead.service} · Added {new Date(lead.captured_at).toLocaleDateString("en-IN")}</p>
                        <p>{lead.source_id ? `Imported from ${sourceLabels.get(lead.source_id) ?? "a registered source"} · item ${lead.external_item_id ?? "unknown"}` : "Entered manually"}</p>
                        <p>Relevance: {lead.relevance ? lead.relevance.replaceAll("_", " ") : "Not rated"}{lead.rejection_reason ? ` · ${lead.rejection_reason.replaceAll("_", " ")}` : ""}</p>
                        <details><summary aria-label={`Read brief and source for ${lead.company}: ${lead.title}`}>Read brief and source</summary><p>{lead.brief}</p><p>Source: {lead.source_reference}</p><p>Permission: {lead.permission_basis.replaceAll("_", " ")}</p></details>
                        <ServiceReview opportunityId={lead.id} canEdit={member.role !== "viewer"} review={serviceReviews.get(lead.id)} />
                        {matchesByOpportunity.get(lead.id)?.map((match, index) => (
                          <MatchReview key={index} match={match} />
                        ))}
                        {member.role !== "viewer" && (
                          <form action={reviewOpportunity} className="product-review" key={`${lead.id}:${lead.status}`}>
                            <input type="hidden" name="id" value={lead.id} />
                            <label>Review status<select name="status" defaultValue={lead.status} aria-label={`Review status for ${lead.company}: ${lead.title}`}>
                              <option value="new">New</option><option value="reviewing">Reviewing</option>
                              <option value="qualified">Qualified</option><option value="archived">Archived</option>
                            </select></label>
                            <button type="submit" aria-label={`Update review status for ${lead.company}: ${lead.title}`}>Update</button>
                          </form>
                        )}
                        {member.role !== "viewer" && <RatingForm key={`${lead.id}:${lead.relevance}:${lead.rejection_reason}`} id={lead.id} name={`${lead.company}: ${lead.title}`} initialRating={lead.relevance} initialReason={lead.rejection_reason} />}
                        {dealsByOpportunity.get(lead.id) ? (
                          <p className="product-deal-state"><strong>In workspace CRM:</strong> {dealsByOpportunity.get(lead.id)!.stage} · <Link href="#crm-pipeline">View pipeline</Link></p>
                        ) : !dealsError && !!serviceReviews.get(lead.id)?.openServices.length && lead.status === "qualified" && member.role !== "viewer" ? (
                          <DealHandoffForm opportunityId={lead.id} name={`${lead.company}: ${lead.title}`} />
                        ) : null}
                      </article>
                    ))}
                  </div>
                </section>
                <section className="product-card" id="crm-pipeline">
                  <h2>CRM pipeline</h2>
                  <p>Showing the 100 most recent durable deals. Stage changes update the CRM, not outreach delivery.</p>
                  {pipelineError || pipelineLeadNames.error || pipelineOpportunityNames.error
                    ? <p role="alert">CRM pipeline could not be loaded. Reload to retry; the new AI/CRM migration may be required.</p>
                    : !pipelineDeals?.length ? <p>No deals yet. Qualify a lead and explicitly add it to CRM.</p>
                      : <div className="product-pipeline">
                        {(["qualified", "proposal", "negotiation", "won", "lost"] as const).map((stage) => {
                          const inStage = pipelineDeals.filter((deal) => deal.stage === stage);
                          return <section key={stage} className="product-pipeline-stage">
                            <h3>{stage} <span>{inStage.length}</span></h3>
                            {inStage.length ? <div className="product-leads">{inStage.map((deal) => {
                              const company = pipelineNames.get(deal.lead_id ?? deal.opportunity_id)
                                ?? `Source unavailable — deal ${deal.id.slice(0, 8)}`;
                              return <article key={deal.id}>
                                <strong>{company}</strong>
                                <DealStageForm deal={deal} company={company} canEdit={member.role !== "viewer"} />
                              </article>;
                            })}</div> : <p>No deals in this stage.</p>}
                          </section>;
                        })}
                      </div>}
                </section>
                {member.role === "owner" && (
                  <section className="product-card"><h2>Recent activity</h2>
                    <p>Workspace changes recorded by the database. Showing the 20 most recent events.</p>
                    {auditError && <p role="alert">Activity could not be loaded. Reload to retry.</p>}
                    {!auditError && !auditEvents?.length && <p>No activity recorded yet.</p>}
                    <ol className="product-activity">
                      {auditEvents?.map((event) => (
                        <li key={event.id}>
                          <span>{auditLabels[event.action] ?? "Workspace changed"}</span>
                          {event.action === "opportunity.reviewed" &&
                            <span> · {event.previous_status} → {event.next_status}</span>}
                          {event.action === "opportunity.rated" &&
                            <span> · {event.previous_relevance?.replaceAll("_", " ") ?? "unrated"} → {event.next_relevance?.replaceAll("_", " ")}{event.next_rejection_reason ? ` (${event.next_rejection_reason.replaceAll("_", " ")})` : ""}</span>}
                          <small>{event.actor_id === user.id ? "You" : "Team member"} · {new Date(event.occurred_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST</small>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
