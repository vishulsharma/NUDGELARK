import Link from "next/link";
import { productClient, productConfigured } from "../../server/product";
import { createAgency, reviewOpportunity, saveOpportunity, saveProfile, sendSignIn, signOut } from "./actions";
import "./product.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Agency workspace | Nudgelark",
  description: "Private agency workspace for recording and reviewing permitted project opportunities.",
  robots: { index: false, follow: false },
};

const notices: Record<string, string> = {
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
};

const auditLabels: Record<string, string> = {
  "workspace.created": "Workspace created",
  "profile.updated": "Agency profile updated",
  "opportunity.created": "Opportunity added",
  "opportunity.reviewed": "Opportunity review changed",
};

export default async function Product({ searchParams }: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const notice = (await searchParams).notice;
  const client = await productClient();
  const { data: auth } = client ? await client.auth.getUser() : { data: { user: null } };
  const user = auth.user;
  const { data: memberships } = user && client
    ? await client.from("agency_memberships")
        .select("workspace_id, role")
        .eq("user_id", user.id).eq("active", true)
    : { data: null };
  const member = memberships?.length === 1 ? memberships[0] : null;
  const { data: workspace } = member && client
    ? await client.from("agency_workspaces").select("name").eq("id", member.workspace_id).single()
    : { data: null };
  const { data: profile } = member && client
    ? await client.from("agency_profiles")
        .select("services, target_customers, minimum_budget_inr")
        .eq("workspace_id", member.workspace_id).single()
    : { data: null };
  const { data: opportunities, error: opportunitiesError } = member && client
    ? await client.from("agency_opportunities")
        .select("id, company, title, service, brief, source_reference, permission_basis, status, captured_at")
        .eq("workspace_id", member.workspace_id)
        .order("captured_at", { ascending: false }).limit(50)
    : { data: null, error: null };
  const { data: auditEvents, error: auditError } = member?.role === "owner" && client
    ? await client.from("agency_audit_events")
        .select("id, actor_id, action, previous_status, next_status, occurred_at")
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
          <p className="product-kicker">REAL PRODUCT · FOUNDATION</p>
          <h1>{workspace?.name ?? "Start your agency workspace"}</h1>
          <p>Keep your agency profile and opportunities in a private workspace. Add opportunities from sources you are allowed to use, then review them with your team.</p>
        </div>
        {notice && notices[notice] && <p className="product-notice" role="status">{notices[notice]}</p>}
        {!productConfigured() ? (
          <section className="product-card"><h2>Configuration needed</h2>
            <p>Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and NUDGELARK_SITE_URL on the server. Apply the product migration before signing in.</p>
          </section>
        ) : !user ? (
          <section className="product-card"><h2>Sign in</h2>
            <p>We will email a one-time link. For a new account, the message may be titled “Confirm your email address.” Open it in this browser.</p>
            <form action={sendSignIn}>
              <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
              <button type="submit">Send sign-in link</button>
            </form>
          </section>
        ) : (
          <>
            <div className="product-identity"><span>Signed in as {user.email}</span><form action={signOut}><button type="submit">Sign out</button></form></div>
            {!member ? (
              <section className="product-card"><h2>Create your agency</h2>
                <p>Your account will own this workspace.</p>
                <form action={createAgency}>
                  <label>Agency name<input name="name" minLength={2} maxLength={100} required /></label>
                  <button type="submit">Create workspace</button>
                </form>
              </section>
            ) : (
              <>
                <section className="product-card"><h2>Agency profile</h2>
                  <p>These details are saved for your workspace. They are not shared with prospects.</p>
                  {member.role === "viewer" ? (
                    <dl className="product-profile-readonly">
                      <div><dt>Services</dt><dd>{profile?.services || "Not set"}</dd></div>
                      <div><dt>Target customers</dt><dd>{profile?.target_customers || "Not set"}</dd></div>
                      <div><dt>Minimum project budget</dt><dd>₹{new Intl.NumberFormat("en-IN").format(profile?.minimum_budget_inr ?? 0)}</dd></div>
                    </dl>
                  ) : (
                    <form action={saveProfile}>
                      <label>Services<textarea name="services" maxLength={500} defaultValue={profile?.services ?? ""} placeholder="For example: Shopify storefronts, Webflow sites" /></label>
                      <label>Target customers<textarea name="target_customers" maxLength={1000} defaultValue={profile?.target_customers ?? ""} placeholder="Describe the businesses you serve" /></label>
                      <label>Minimum project budget (₹)<input name="minimum_budget_inr" type="number" min="0" max="1000000000" step="1" defaultValue={profile?.minimum_budget_inr ?? 0} required /></label>
                      <button type="submit">Save profile</button>
                    </form>
                  )}
                </section>
                {member.role !== "viewer" && (
                  <section className="product-card"><h2>Add an opportunity</h2>
                    <p>Record a brief you received or have permission to evaluate. No source is fetched and nothing is sent.</p>
                    <form action={saveOpportunity}>
                      <label>Company<input name="company" minLength={2} maxLength={120} required /></label>
                      <label>Project title<input name="title" minLength={2} maxLength={160} required /></label>
                      <label>Service needed<input name="service" minLength={2} maxLength={100} required /></label>
                      <label>Project brief<textarea name="brief" minLength={20} maxLength={4000} required /></label>
                      <label>Source reference<input name="source_reference" minLength={3} maxLength={1000} placeholder="Link or internal reference" required /></label>
                      <label>Permission to use this source
                        <select name="permission_basis" required defaultValue="">
                          <option value="" disabled>Choose one</option>
                          <option value="direct_request">Direct request to our agency</option>
                          <option value="permitted_public_source">Public source permitting this use</option>
                          <option value="authorized_other">Other authorized source</option>
                        </select>
                      </label>
                      <label className="product-check"><input type="checkbox" name="permission_attested" value="yes" required />I confirm our agency may use this information for internal evaluation.</label>
                      <button type="submit">Save opportunity</button>
                    </form>
                  </section>
                )}
                <section className="product-card"><h2>Opportunities</h2>
                  <p>Showing the 50 most recent entries. Briefs and source references are shown as entered by your team.</p>
                  {opportunitiesError && <p role="alert">Opportunities could not be loaded. Reload to retry.</p>}
                  {!opportunitiesError && !opportunities?.length && <p>No opportunities recorded yet.</p>}
                  <div className="product-leads">
                    {opportunities?.map((lead) => (
                      <article key={lead.id}>
                        <div className="product-lead-head"><div><strong>{lead.company}</strong><h3>{lead.title}</h3></div><span>{lead.status}</span></div>
                        <p>{lead.service} · Added {new Date(lead.captured_at).toLocaleDateString("en-IN")}</p>
                        <details><summary aria-label={`Read brief and source for ${lead.company}: ${lead.title}`}>Read brief and source</summary><p>{lead.brief}</p><p>Source: {lead.source_reference}</p><p>Permission: {lead.permission_basis.replaceAll("_", " ")}</p></details>
                        {member.role !== "viewer" && (
                          <form action={reviewOpportunity} className="product-review">
                            <input type="hidden" name="id" value={lead.id} />
                            <label>Review status<select name="status" defaultValue={lead.status}>
                              <option value="new">New</option><option value="reviewing">Reviewing</option>
                              <option value="qualified">Qualified</option><option value="archived">Archived</option>
                            </select></label>
                            <button type="submit" aria-label={`Update review status for ${lead.company}: ${lead.title}`}>Update</button>
                          </form>
                        )}
                      </article>
                    ))}
                  </div>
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
