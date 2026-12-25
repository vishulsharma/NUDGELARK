"use server";

import { redirect } from "next/navigation";
import { productClient } from "../../server/product";
import { isUuid } from "../../server/source-input";

const reviewStatuses = ["new", "reviewing", "qualified", "archived"];
const dealStages = ["qualified", "proposal", "negotiation", "won", "lost"];
const channels = ["email", "linkedin", "x"];
const styles = ["standard", "concise"];
const value = (form: FormData, name: string) => {
  const raw = form.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};

async function editorContext(ownerOnly = false) {
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/product?notice=sign-in");
  const { data: memberships, error } = await client.from("agency_memberships")
    .select("workspace_id, role").eq("user_id", auth.user.id).eq("active", true);
  const member = memberships?.length === 1 ? memberships[0] : null;
  if (error || !member || !(ownerOnly ? member.role === "owner" : ["owner", "editor"].includes(member.role)))
    redirect("/product?notice=access-denied");
  return { client, workspaceId: member.workspace_id };
}

export async function reviewImportedLead(form: FormData) {
  const { client, workspaceId } = await editorContext();
  const leadId = value(form, "lead_id");
  const status = value(form, "status");
  if (!isUuid(leadId) || !reviewStatuses.includes(status))
    redirect("/product?notice=lead-review-error");
  const { data: lead, error: readError } = await client.from("agency_leads")
    .select("id").eq("workspace_id", workspaceId).eq("id", leadId).maybeSingle();
  if (readError || !lead) redirect("/product?notice=lead-review-error");
  const { data, error } = await client.rpc("set_imported_lead_review", { lead_id: leadId, status });
  if (error || data !== leadId) redirect("/product?notice=lead-review-error");
  redirect("/product?notice=lead-review-saved");
}

export async function handoffImportedLead(form: FormData) {
  const { client, workspaceId } = await editorContext();
  const leadId = value(form, "lead_id");
  if (!isUuid(leadId)) redirect("/product?notice=lead-deal-error");
  const { data: lead, error: readError } = await client.from("agency_leads")
    .select("id").eq("workspace_id", workspaceId).eq("id", leadId).maybeSingle();
  if (readError || !lead) redirect("/product?notice=lead-deal-error");
  const { data, error } = await client.rpc("create_deal_from_lead", { lead_id: leadId });
  if (error || !isUuid(data)) redirect("/product?notice=lead-deal-error");
  redirect("/product?notice=lead-deal-saved");
}

export async function updateCrmStage(form: FormData) {
  const { client, workspaceId } = await editorContext();
  const dealId = value(form, "deal_id");
  const stage = value(form, "stage");
  if (!isUuid(dealId) || !dealStages.includes(stage))
    redirect("/product?notice=deal-stage-error");
  const { data, error } = await client.from("agency_deals").update({ stage })
    .eq("workspace_id", workspaceId).eq("id", dealId).select("id").maybeSingle();
  if (error || !data) redirect("/product?notice=deal-stage-error");
  redirect("/product?notice=deal-stage-saved");
}

export async function createLeadDraft(form: FormData) {
  const { client, workspaceId } = await editorContext();
  const leadId = value(form, "lead_id");
  const channel = value(form, "channel");
  const style = value(form, "style");
  if (!isUuid(leadId) || !channels.includes(channel) || !styles.includes(style))
    redirect("/product?notice=draft-error");
  const { data: lead, error: readError } = await client.from("agency_leads")
    .select("id").eq("workspace_id", workspaceId).eq("id", leadId).maybeSingle();
  if (readError || !lead) redirect("/product?notice=draft-error");
  const { data, error } = await client.rpc("create_lead_draft", { lead_id: leadId, channel, style });
  if (error || !isUuid(data)) redirect("/product?notice=draft-error");
  redirect("/product?notice=draft-created");
}

export async function reviewLeadDraft(form: FormData) {
  const { client, workspaceId } = await editorContext(true);
  const draftId = value(form, "draft_id");
  const decision = value(form, "decision");
  if (!isUuid(draftId) || !["approved", "rejected"].includes(decision) ||
      value(form, "reviewed_exact_content") !== "yes")
    redirect("/product?notice=draft-review-error");
  const { data: draft, error: readError } = await client.from("agency_draft_versions")
    .select("id").eq("workspace_id", workspaceId).eq("id", draftId).maybeSingle();
  if (readError || !draft) redirect("/product?notice=draft-review-error");
  const { data, error } = await client.rpc("review_lead_draft", { draft_version_id: draftId, decision });
  if (error || data !== draftId) redirect("/product?notice=draft-review-error");
  redirect("/product?notice=draft-reviewed");
}
