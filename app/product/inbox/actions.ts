"use server";

import { revalidatePath } from "next/cache";
import { productClient } from "../../../server/product";
import { suggestInboxResponse, type InboxIntent } from "../../../server/inbox-response-core";
import { inboxModelOptions } from "../../../server/inbox-openai";

export type InboxState = { message: string; ok: boolean };
const invalid = (message: string): InboxState => ({ message, ok: false });
const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function context(ownerOnly = false) {
  const client = await productClient();
  if (!client) return null;
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return null;
  const { data, error } = await client.from("agency_memberships").select("workspace_id,role")
    .eq("user_id", auth.user.id).eq("active", true);
  if (error || data?.length !== 1 || !["owner", "editor"].includes(data[0].role) ||
      (ownerOnly && data[0].role !== "owner")) return null;
  return { client, workspace: data[0].workspace_id };
}

function saved(message: string): InboxState {
  revalidatePath("/product/inbox");
  revalidatePath("/product");
  return { message, ok: true };
}

export async function ingestReply(_previous: InboxState, form: FormData): Promise<InboxState> {
  const ctx = await context();
  if (!ctx) return invalid("Inbox access unavailable.");
  const lead = field(form, "lead_id"), event = field(form, "event_id"), body = field(form, "body");
  const received = field(form, "received_at");
  if (!uuid.test(lead) || event.trim().length < 3 || event.length > 200 || !body.trim() || body.length > 4000 ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(received) || !Number.isFinite(Date.parse(received)))
    return invalid("Provide a synthetic lead, unique receipt ID, ISO timestamp with timezone and 1–4,000 characters of fictional reply text.");
  const { data, error } = await ctx.client.from("agency_leads").select("contact_email")
    .eq("workspace_id", ctx.workspace).eq("id", lead).eq("mock", true).gt("permission_expires_at", new Date().toISOString()).maybeSingle();
  if (error || !data?.contact_email) return invalid("Synthetic lead unavailable.");
  const result = await ctx.client.rpc("record_offline_inbox_message", { lead_id: lead, message_id: event,
    sender: data.contact_email, received_at: received, body });
  return result.error ? invalid("Reply not recorded. Check the receipt ID, synthetic address and workspace access. An existing ID must match the original content exactly.")
    : saved("Synthetic reply recorded or already present. Follow-ups are stopped.");
}

export async function saveResponse(message: string, previousId: string | null, request: string,
  mode: "template" | "edit" | "model", _previous: InboxState, form: FormData): Promise<InboxState> {
  const ctx = await context();
  if (!ctx || !uuid.test(message) || !uuid.test(request) || (previousId !== null && !uuid.test(previousId)))
    return invalid("Inbox access unavailable.");
  let recipe: string | null = null;
  let subject: string | null = null, body: string | null = null;
  if (mode === "template" || mode === "model") {
    const { data, error } = await ctx.client.from("agency_inbox_messages").select("intent")
      .eq("workspace_id", ctx.workspace).eq("id", message).maybeSingle();
    if (error || !data) return invalid("Reply unavailable.");
    let options = { alternative: field(form, "variant") === "alternative" } as NonNullable<Parameters<typeof suggestInboxResponse>[1]>;
    if (mode === "model") {
      const model = inboxModelOptions(ctx.workspace,message,previousId,request);
      if (!model || field(form, "approved") !== "yes") return invalid("Approved model budget and explicit owner request required.");
      const allowed = await ctx.client.rpc("inbox_model_recipe_allowed", {message_id:message,previous_id:previousId});
      if (allowed.error || allowed.data !== true) return invalid("Current owner approval or eligible reply unavailable.");
      options = model;
    }
    const proposal = await suggestInboxResponse({ workspace_id: ctx.workspace, intent: data.intent as InboxIntent, mock: true }, options);
    if (!proposal.recipe) return invalid(mode === "model" ? "Model suggestion unavailable or budget blocked. No draft was saved; review the offline suggestion instead." : "No automatic suggestion is available for this intent.");
    recipe = proposal.recipe;
  } else if (mode === "edit") {
    subject = field(form, "subject"); body = field(form, "body");
    if (!subject.trim() || subject.length > 200 || /[\u0000-\u001f\u007f]/.test(subject) || !body.trim() || body.length > 4000)
      return invalid("Enter a subject (1–200 characters, no line breaks) and response (1–4,000 characters).");
  } else return invalid("Unknown draft action.");
  const result = await ctx.client.rpc("save_offline_inbox_response", { message_id: message, previous_id: previousId,
    request_id: request, template_key: recipe, subject, body });
  return result.error ? invalid("Draft not saved. The reply may be stale, suppressed, unresolved, expired or superseded. Reload and review the latest context.")
    : saved(mode === "model" ? "Model selected a vetted response recipe. New template version saved for human review; nothing sent." : "New response version saved for human content review. Nothing sent.");
}

export async function reviewOptOut(message: string, request: string, _previous: InboxState, form: FormData): Promise<InboxState> {
  const ctx = await context(true);
  const decision = field(form, "decision");
  if (!ctx || !uuid.test(message) || !uuid.test(request) || !["confirm_unsubscribe", "not_unsubscribe"].includes(decision))
    return invalid("Active owner review required.");
  const result = await ctx.client.rpc("review_offline_inbox_opt_out", { message_id: message, request_id: request, decision });
  return result.error ? invalid("Opt-out review not saved. Reload and check the current suppression status.")
    : saved(decision === "confirm_unsubscribe" ? "Unsubscribe confirmed; contact suppressed." : "Possible opt-out reviewed. Any existing suppression remains in effect.");
}

export async function reviewResponse(draft: string, recipient: string, subject: string, body: string,
  _previous: InboxState, form: FormData): Promise<InboxState> {
  const ctx = await context(true);
  const decision = field(form, "decision");
  if (!ctx || !uuid.test(draft) || !["approved", "rejected"].includes(decision)) return invalid("Active owner review required.");
  const result = await ctx.client.rpc("review_offline_inbox_response", { draft_id: draft, recipient_email: recipient,
    subject, body, decision });
  return result.error ? invalid("Review not saved. The exact version or authorization may be stale; reload and review the current draft.")
    : saved(decision === "approved" ? "Exact response content approved. This is not dispatch authorization." : "Response version rejected. Save a new version to revise it.");
}
