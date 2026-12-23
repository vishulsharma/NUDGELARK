"use server";

import { redirect } from "next/navigation";
import { productClient } from "../../server/product";

export async function sendSignIn(form: FormData) {
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const email = String(form.get("email") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    redirect("/product?notice=email");
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: new URL("/product/auth/callback", process.env.NUDGELARK_SITE_URL!).toString(),
    },
  });
  if (error?.status === 429) redirect("/product?notice=mail-rate-limit");
  if (error) redirect("/product?notice=mail-error");
  redirect("/product?notice=check-email");
}

export async function signOut() {
  const client = await productClient();
  if (client) await client.auth.signOut();
  redirect("/product");
}

export async function createAgency(form: FormData) {
  const client = await productClient();
  if (!client || !(await client.auth.getUser()).data.user)
    redirect("/product?notice=sign-in");
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 100)
    redirect("/product?notice=agency-name");
  const { error } = await client.rpc("create_agency_workspace", {
    workspace_name: name,
  });
  if (error) redirect("/product?notice=agency-error");
  redirect("/product?notice=agency-created");
}

export async function saveProfile(form: FormData) {
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/product?notice=sign-in");
  const services = String(form.get("services") ?? "").trim();
  const target_customers = String(form.get("target_customers") ?? "").trim();
  const minimum_budget_inr = Number(form.get("minimum_budget_inr"));
  if (
    services.length > 500 || target_customers.length > 1000 ||
    !Number.isSafeInteger(minimum_budget_inr) ||
    minimum_budget_inr < 0 || minimum_budget_inr > 1_000_000_000
  ) redirect("/product?notice=profile-invalid");
  const { data: memberships, error: membershipError } = await client
    .from("agency_memberships")
    .select("workspace_id, role")
    .eq("user_id", auth.user.id)
    .eq("active", true);
  if (membershipError || memberships?.length !== 1 ||
      !["owner", "editor"].includes(memberships[0].role))
    redirect("/product?notice=access-denied");
  const { data, error } = await client.from("agency_profiles")
    .update({ services, target_customers, minimum_budget_inr, updated_at: new Date().toISOString() })
    .eq("workspace_id", memberships[0].workspace_id)
    .select("workspace_id")
    .single();
  if (error || !data) redirect("/product?notice=save-error");
  redirect("/product?notice=saved");
}

const value = (form: FormData, name: string) => {
  const raw = form.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};

async function editorWorkspace() {
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/product?notice=sign-in");
  const { data: memberships, error } = await client
    .from("agency_memberships")
    .select("workspace_id, role")
    .eq("user_id", auth.user.id)
    .eq("active", true);
  if (error || memberships?.length !== 1 ||
      !["owner", "editor"].includes(memberships[0].role))
    redirect("/product?notice=access-denied");
  return { client, workspaceId: memberships[0].workspace_id };
}

export async function saveOpportunity(form: FormData) {
  const { client, workspaceId } = await editorWorkspace();
  const company = value(form, "company");
  const title = value(form, "title");
  const service = value(form, "service");
  const brief = value(form, "brief");
  const source_reference = value(form, "source_reference");
  const permission_basis = value(form, "permission_basis");
  if (
    company.length < 2 || company.length > 120 ||
    title.length < 2 || title.length > 160 ||
    service.length < 2 || service.length > 100 ||
    brief.length < 20 || brief.length > 4000 ||
    source_reference.length < 3 || source_reference.length > 1000 ||
    !["direct_request", "permitted_public_source", "authorized_other"].includes(permission_basis) ||
    value(form, "permission_attested") !== "yes"
  ) redirect("/product?notice=lead-invalid");
  const { data, error } = await client.from("agency_opportunities")
    .insert({ workspace_id: workspaceId, company, title, service, brief,
      source_reference, permission_basis })
    .select("id").single();
  if (error || !data) redirect("/product?notice=lead-error");
  redirect("/product?notice=lead-saved");
}

export async function reviewOpportunity(form: FormData) {
  const { client, workspaceId } = await editorWorkspace();
  const id = value(form, "id");
  const status = value(form, "status");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
      !["new", "reviewing", "qualified", "archived"].includes(status))
    redirect("/product?notice=review-invalid");
  const { data, error } = await client.from("agency_opportunities")
    .update({ status }).eq("id", id).eq("workspace_id", workspaceId)
    .select("id").single();
  if (error || !data) redirect("/product?notice=review-error");
  redirect("/product?notice=review-saved");
}
