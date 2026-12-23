import Link from "next/link";
import { productClient, productConfigured } from "../../server/product";
import { createAgency, saveProfile, sendSignIn, signOut } from "./actions";
import "./product.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agency workspace | Nudgelark" };

const notices: Record<string, string> = {
  configure: "Set the Supabase and site URL environment variables to enable this workspace.",
  email: "Enter a valid email address.",
  "mail-error": "We could not send a sign-in link. Try again shortly.",
  "check-email": "Check your email for a sign-in link.",
  "link-invalid": "This sign-in link is invalid or expired. Request another one.",
  "sign-in": "Sign in to continue.",
  "agency-name": "Enter an agency name between 2 and 100 characters.",
  "agency-error": "We could not create the agency workspace.",
  "agency-created": "Agency workspace created.",
  "profile-invalid": "Check the profile fields and budget amount.",
  "access-denied": "Your account cannot edit this workspace.",
  "save-error": "The profile could not be saved. Try again.",
  saved: "Profile saved.",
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
          <p>Store your agency details in a private workspace. Lead sources and outreach will be added only after their access and review rules are ready.</p>
        </div>
        {notice && notices[notice] && <p className="product-notice" role="status">{notices[notice]}</p>}
        {!productConfigured() ? (
          <section className="product-card"><h2>Configuration needed</h2>
            <p>Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and NUDGELARK_SITE_URL on the server. Apply the product migration before signing in.</p>
          </section>
        ) : !user ? (
          <section className="product-card"><h2>Sign in</h2>
            <p>We will email you a one-time sign-in link.</p>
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
              <section className="product-card"><h2>Agency profile</h2>
                <p>These details are saved for your workspace. They are not shared with prospects.</p>
                <form action={saveProfile}>
                  <label>Services<textarea name="services" maxLength={500} defaultValue={profile?.services ?? ""} placeholder="For example: Shopify storefronts, Webflow sites" /></label>
                  <label>Target customers<textarea name="target_customers" maxLength={1000} defaultValue={profile?.target_customers ?? ""} placeholder="Describe the businesses you serve" /></label>
                  <label>Minimum project budget (₹)<input name="minimum_budget_inr" type="number" min="0" max="1000000000" step="1" defaultValue={profile?.minimum_budget_inr ?? 0} required /></label>
                  {member.role !== "viewer" && <button type="submit">Save profile</button>}
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
