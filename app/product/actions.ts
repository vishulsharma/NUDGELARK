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
