"use server";

import { redirect } from "next/navigation";
import { productClient } from "../../server/product";
import { basisForKind, endOfIstDay, isUuid } from "../../server/source-input";
import type { OpportunityFormState } from "./opportunity-state";
import type { ProfileFormState } from "./profile-form-state";
import type { SourceFormState } from "./source-form-state";
import type { ImportFormState } from "./import-form-state";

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

export async function saveProfile(previous: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/product?notice=sign-in");
  const services = value(form, "services");
  const target_customers = value(form, "target_customers");
  const budget = value(form, "minimum_budget_inr");
  const minimum_budget_inr = Number(budget);
  const attempted = {
    attempt: Number.isSafeInteger(previous?.attempt) && previous.attempt >= 0 && previous.attempt < Number.MAX_SAFE_INTEGER
      ? previous.attempt + 1 : 1,
    values: {
      services: services.slice(0, 500), target_customers: target_customers.slice(0, 1000),
      minimum_budget_inr: budget.slice(0, 20),
    },
  };
  if (
    services.length > 500 || target_customers.length > 1000 ||
    budget === "" ||
    !Number.isSafeInteger(minimum_budget_inr) ||
    minimum_budget_inr < 0 || minimum_budget_inr > 1_000_000_000
  ) return { ...attempted, message: "Check the profile fields and budget amount." };
  const { data: memberships, error: membershipError } = await client
    .from("agency_memberships")
    .select("workspace_id, role")
    .eq("user_id", auth.user.id)
    .eq("active", true);
  if (membershipError || memberships?.length !== 1 ||
      !["owner", "editor"].includes(memberships[0].role))
    redirect("/product?notice=access-denied");
  const { data, error } = await client.from("agency_profiles")
    .update({ services, target_customers, minimum_budget_inr })
    .eq("workspace_id", memberships[0].workspace_id)
    .select("workspace_id")
    .single();
  if (error || !data) return { ...attempted, message: "The profile could not be saved. Your entries are still here; try again." };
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

async function ownerWorkspace() {
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/product?notice=sign-in");
  const { data: memberships, error } = await client.from("agency_memberships")
    .select("workspace_id, role")
    .eq("user_id", auth.user.id).eq("active", true);
  if (error || memberships?.length !== 1 || memberships[0].role !== "owner")
    redirect("/product?notice=access-denied");
  return { client, workspaceId: memberships[0].workspace_id };
}

export async function saveOpportunity(previous: OpportunityFormState, form: FormData): Promise<OpportunityFormState> {
  const { client, workspaceId } = await editorWorkspace();
  const company = value(form, "company");
  const title = value(form, "title");
  const service = value(form, "service");
  const brief = value(form, "brief");
  const source_reference = value(form, "source_reference");
  const permission_basis = value(form, "permission_basis");
  const permission_attested = value(form, "permission_attested") === "yes";
  const attempted = {
    attempt: Number.isSafeInteger(previous?.attempt) && previous.attempt >= 0
      ? previous.attempt + 1 : 1,
    values: {
      company: company.slice(0, 120), title: title.slice(0, 160),
      service: service.slice(0, 100), brief: brief.slice(0, 4000),
      source_reference: source_reference.slice(0, 1000),
      permission_basis: permission_basis.slice(0, 50), permission_attested,
    },
  };
  if (
    company.length < 2 || company.length > 120 ||
    title.length < 2 || title.length > 160 ||
    service.length < 2 || service.length > 100 ||
    brief.length < 20 || brief.length > 4000 ||
    source_reference.length < 3 || source_reference.length > 1000 ||
    !["direct_request", "permitted_public_source", "authorized_other"].includes(permission_basis) ||
    !permission_attested
  ) return { ...attempted, message: "Check the opportunity details and confirm you may use the source." };
  const { data, error } = await client.from("agency_opportunities")
    .insert({ workspace_id: workspaceId, company, title, service, brief,
      source_reference, permission_basis })
    .select("id").single();
  if (error || !data) return { ...attempted, message: "The opportunity could not be saved. Your entries are still here; try again." };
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

export async function createDealFromOpportunity(form: FormData) {
  const { client } = await editorWorkspace();
  const id = value(form, "opportunity_id");
  if (!isUuid(id)) redirect("/product?notice=deal-invalid");
  // The database function derives the workspace, checks the current member's
  // editor role and requires a qualified opportunity in that workspace.
  const { data, error } = await client.rpc("create_deal_from_opportunity", {
    opportunity_id: id,
  });
  if (error || !isUuid(data)) redirect("/product?notice=deal-error");
  redirect("/product?notice=deal-saved");
}

export async function rateOpportunity(form: FormData) {
  const { client, workspaceId } = await editorWorkspace();
  const id = value(form, "id");
  const relevance = value(form, "relevance");
  const reason = value(form, "rejection_reason");
  const allowedReasons = [
    "service_mismatch", "budget_mismatch", "customer_mismatch",
    "timing_mismatch", "insufficient_information", "other",
  ];
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
    !["relevant", "not_relevant"].includes(relevance) ||
    (relevance === "not_relevant" && !allowedReasons.includes(reason))
  ) redirect("/product?notice=rating-invalid");
  const { data, error } = await client.from("agency_opportunities")
    .update({ relevance, rejection_reason: relevance === "relevant" ? null : reason })
    .eq("id", id).eq("workspace_id", workspaceId)
    .select("id").single();
  if (error || !data) redirect("/product?notice=rating-error");
  redirect("/product?notice=rating-saved");
}

export async function registerSource(previous: SourceFormState, form: FormData): Promise<SourceFormState> {
  const { client, workspaceId } = await ownerWorkspace();
  const kind = value(form, "kind");
  const label = value(form, "label");
  const permission_evidence = value(form, "permission_evidence");
  const permission_expires_at = value(form, "permission_expires_at");
  const permission_attested = value(form, "permission_attested") === "yes";
  const attempted = {
    attempt: Number.isSafeInteger(previous?.attempt) && previous.attempt >= 0 &&
      previous.attempt < Number.MAX_SAFE_INTEGER ? previous.attempt + 1 : 1,
    values: {
      kind: kind.slice(0, 32), label: label.slice(0, 120),
      permission_evidence: permission_evidence.slice(0, 1000),
      permission_expires_at: permission_expires_at.slice(0, 10),
      permission_attested,
    },
  };
  const permission_basis = basisForKind(kind);
  const expiry = endOfIstDay(permission_expires_at);
  if (!permission_basis || label.length < 2 || label.length > 120 ||
      permission_evidence.length < 10 || permission_evidence.length > 1000 ||
      !expiry || !permission_attested)
    return { ...attempted, message: "Choose an agency source, provide permission evidence and a future expiry date, then confirm your assertion." };
  const { data, error } = await client.from("agency_sources")
    .insert({ workspace_id: workspaceId, kind, label, permission_basis,
      permission_evidence, permission_expires_at: expiry })
    .select("id").single();
  if (error || !data)
    return { ...attempted, message: "The source could not be registered. Your entries are still here; try again." };
  redirect("/product?notice=source-saved");
}

export async function setSourceEnabled(form: FormData) {
  const { client, workspaceId } = await ownerWorkspace();
  const id = value(form, "id");
  const enabledValue = value(form, "enabled");
  if (!isUuid(id) || !["yes", "no"].includes(enabledValue))
    redirect("/product?notice=source-invalid");
  const enabled = enabledValue === "yes";
  const { data: source, error: lookupError } = await client.from("agency_sources")
    .select("id, permission_expires_at")
    .eq("id", id).eq("workspace_id", workspaceId).single();
  if (lookupError || !source) redirect("/product?notice=source-error");
  if (enabled && new Date(source.permission_expires_at).getTime() <= Date.now())
    redirect("/product?notice=source-expired");
  const { data, error } = await client.from("agency_sources")
    .update({ enabled }).eq("id", id).eq("workspace_id", workspaceId)
    .select("id").single();
  if (error || !data) redirect("/product?notice=source-error");
  redirect("/product?notice=source-updated");
}

export async function importSourceItem(previous: ImportFormState, form: FormData): Promise<ImportFormState> {
  const { client, workspaceId } = await editorWorkspace();
  const source_id = value(form, "source_id");
  const external_item_id = value(form, "external_item_id");
  const company = value(form, "company");
  const title = value(form, "title");
  const service = value(form, "service");
  const brief = value(form, "brief");
  const source_reference = value(form, "source_reference");
  const attempted = {
    attempt: Number.isSafeInteger(previous?.attempt) && previous.attempt >= 0 &&
      previous.attempt < Number.MAX_SAFE_INTEGER ? previous.attempt + 1 : 1,
    values: {
      source_id: source_id.slice(0, 36), external_item_id: external_item_id.slice(0, 500),
      company: company.slice(0, 120), title: title.slice(0, 160),
      service: service.slice(0, 100), brief: brief.slice(0, 4000),
      source_reference: source_reference.slice(0, 1000),
    },
  };
  if (!isUuid(source_id) || external_item_id.length < 1 || external_item_id.length > 500 ||
      company.length < 2 || company.length > 120 || title.length < 2 || title.length > 160 ||
      service.length < 2 || service.length > 100 || brief.length < 20 || brief.length > 4000 ||
      source_reference.length < 3 || source_reference.length > 1000)
    return { ...attempted, message: "Check the source, item ID and opportunity details." };
  const { data: source, error: lookupError } = await client.from("agency_sources")
    .select("id, kind, permission_basis, permission_expires_at, enabled")
    .eq("id", source_id).eq("workspace_id", workspaceId).single();
  if (lookupError || !source || !source.enabled ||
      new Date(source.permission_expires_at).getTime() <= Date.now() ||
      basisForKind(source.kind) !== source.permission_basis)
    return { ...attempted, message: "This source is unavailable or its permission has expired. Ask the owner to review it." };
  const { data, error } = await client.from("agency_opportunities")
    .insert({ workspace_id: workspaceId, source_id, external_item_id,
      company, title, service, brief, source_reference,
      permission_basis: source.permission_basis })
    .select("id").single();
  if (error?.code === "23505")
    return { ...attempted, message: "This source item is already in the workspace." };
  if (error || !data)
    return { ...attempted, message: "The source item could not be imported. Your entries are still here; try again." };
  redirect("/product?notice=import-saved");
}
