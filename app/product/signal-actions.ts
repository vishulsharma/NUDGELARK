"use server";

import { redirect } from "next/navigation";
import { productClient } from "../../server/product";
import { endOfIstDay, observedInstant } from "../../server/source-input";

export async function recordSignal(form: FormData) {
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/product?notice=sign-in");
  const { data: roles, error: roleError } = await client.from("agency_memberships")
    .select("workspace_id, role").eq("user_id", user.id).eq("active", true);
  const role = roles?.length === 1 ? roles[0] : null;
  if (roleError || !role || !["owner", "editor"].includes(role.role)) redirect("/product?notice=access-denied");

  const leadId = field("lead_id");
  const kind = field("signal_kind");
  const headline = field("headline");
  const evidence = field("evidence_reference");
  const recordId = field("source_record_id");
  const permission = field("permission_reference");
  const observed = observedInstant(field("observed_at"));
  const expiry = endOfIstDay(field("expiry"));
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(leadId) ||
    !["hiring", "news", "website"].includes(kind) || !headline || !evidence || !recordId ||
    !permission || !observed || !expiry || Date.parse(expiry) <= Date.now()) redirect("/product?notice=signal-invalid");

  const { error } = await client.from("agency_signals").insert({
    workspace_id: role.workspace_id,
    lead_id: leadId,
    signal_kind: kind,
    headline,
    evidence_reference: evidence,
    source_kind: "agency_observation",
    source_record_id: recordId,
    permission_reference: permission,
    permission_expires_at: expiry,
    observed_at: observed,
    expires_at: expiry,
  });
  if (error) redirect(error.code === "23505" ? "/product?notice=signal-duplicate" : "/product?notice=signal-error");
  redirect("/product?notice=signal-saved");
}
