"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { productClient } from "../../server/product";
import { endOfIstDay } from "../../server/source-input";
import { LeadImportError, parseLeadCsv, scopeLeadBatch } from "../../server/lead-import-core";
import type { ScopedLead } from "../../server/lead-import-core";
import { lookupSyntheticProvider, verifyEmailWithSyntheticMock } from "../../server/lead-import-mocks";

export type LeadImportState = {
  attempt: number;
  message: string;
  inserted: number;
  duplicates: number;
  mock: boolean;
  verification: { valid: number; invalid: number; risky: number; unknown: number };
};

const emptyVerification = () => ({ valid: 0, invalid: 0, risky: 0, unknown: 0 });
const value = (form: FormData, name: string) => {
  const raw = form.get(name);
  return typeof raw === "string" ? raw.trim() : "";
};
const nextAttempt = (previous: LeadImportState) => Number.isSafeInteger(previous?.attempt) && previous.attempt >= 0
  ? previous.attempt + 1 : 1;
const failed = (attempt: number, message: string, mock: boolean): LeadImportState =>
  ({ attempt, message, inserted: 0, duplicates: 0, mock, verification: emptyVerification() });

async function editorContext() {
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/product?notice=sign-in");
  const { data: memberships, error } = await client.from("agency_memberships")
    .select("workspace_id, role").eq("user_id", auth.user.id).eq("active", true);
  if (error || memberships?.length !== 1 || !["owner", "editor"].includes(memberships[0].role))
    redirect("/product?notice=access-denied");
  return { client, workspaceId: memberships[0].workspace_id };
}

type Client = NonNullable<Awaited<ReturnType<typeof productClient>>>;

function insertPayload(item: ScopedLead) {
  return {
    workspace_id: item.workspace_id, company: item.company, domain: item.domain,
    service: item.service, brief: item.brief, contact_email: item.contact_email,
    source_kind: item.source_kind, source_reference: item.source_reference,
    license_ref: item.license_ref, permission_expires_at: item.permission_expires_at,
    provider_record_id: item.provider_record_id ?? null,
  };
}

async function persistBatch(client: Client, leads: ScopedLead[]) {
  let inserted = 0;
  let duplicates = 0;
  // Small batches make the common path inexpensive. On a unique-key conflict,
  // retry that batch one row at a time so a replay skips duplicates without
  // dropping new records in the same CSV.
  for (let start = 0; start < leads.length; start += 25) {
    const chunk = leads.slice(start, start + 25);
    const bulk = await client.from("agency_leads")
      .insert(chunk.map(insertPayload)).select("id, contact_email");
    const added: NonNullable<typeof bulk.data> = [];
    if (bulk.error?.code === "23505") {
      for (const item of chunk) {
        const single = await client.from("agency_leads")
          .insert(insertPayload(item)).select("id, contact_email").single();
        if (single.error?.code === "23505") { duplicates++; continue; }
        if (single.error || !single.data) throw new Error(`Lead insert failed after ${inserted} records.`);
        added.push(single.data);
      }
    } else if (bulk.error || !bulk.data) {
      throw new Error(`Lead insert failed after ${inserted} records.`);
    } else {
      added.push(...bulk.data);
    }
    inserted += added.length;
  }
  return { inserted, duplicates };
}

async function verifySyntheticRecords(client: Client, workspaceId: string, leads: ScopedLead[]) {
  const verification = emptyVerification();
  for (const lead of leads) {
    const { data: saved, error } = await client.from("agency_leads")
      .select("id, contact_email").eq("workspace_id", workspaceId)
      .eq("source_kind", "licensed_provider_mock")
      .eq("provider_record_id", lead.provider_record_id!).maybeSingle();
    if (error) throw new Error("Synthetic verification lookup failed.");
    if (!saved) continue; // This fixture collided with an existing, different lead.
    const check = verifyEmailWithSyntheticMock(saved.contact_email);
    const update = await client.from("agency_leads")
      .update({ verification_status: check.status }).eq("id", saved.id)
      .eq("workspace_id", workspaceId).select("id").single();
    if (update.error || !update.data) throw new Error("Synthetic verification update failed.");
    verification[check.status]++;
  }
  return verification;
}

export async function importLeadCsv(previous: LeadImportState, form: FormData): Promise<LeadImportState> {
  const attempt = nextAttempt(previous);
  const { client, workspaceId } = await editorContext();
  const file = form.get("lead_csv");
  if (!(file instanceof File) || file.size === 0 || file.size > 256 * 1024)
    return failed(attempt, "Choose a lead CSV no larger than 256 KB.", false);
  const reference = value(form, "source_reference");
  const expiry = endOfIstDay(value(form, "permission_expires_at"));
  if (reference.length < 3 || reference.length > 500 || !expiry ||
      value(form, "permission_attested") !== "yes")
    return failed(attempt, "Provide a source reference, future permission date and source permission assertion.", false);
  try {
    const candidates = parseLeadCsv(await file.text());
    const scoped = scopeLeadBatch({ workspaceId, candidates,
      source: { kind: "agency_csv", reference, permissionExpiresAt: expiry, attested: true } });
    const persisted = await persistBatch(client, scoped.accepted);
    revalidatePath("/product");
    return { attempt, message: `${persisted.inserted} leads imported; ${scoped.duplicate_count + persisted.duplicates} duplicates skipped. Email verification has not run.`,
      inserted: persisted.inserted, duplicates: scoped.duplicate_count + persisted.duplicates,
      mock: false, verification: emptyVerification() };
  } catch (error) {
    revalidatePath("/product");
    return failed(attempt, error instanceof LeadImportError ? error.message : "The import stopped. Some earlier rows may have been saved; reload before retrying.", false);
  }
}

export async function importSyntheticProvider(previous: LeadImportState, form: FormData): Promise<LeadImportState> {
  const attempt = nextAttempt(previous);
  const { client, workspaceId } = await editorContext();
  const query = value(form, "query");
  if (query.length < 2 || query.length > 80)
    return failed(attempt, "Enter a search of 2–80 characters for the synthetic fixture.", true);
  const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const fixture = lookupSyntheticProvider({ query, mockLicenseRef: "synthetic-license-for-tests", permissionExpiresAt: expiry });
  if (fixture.records.length === 0)
    return failed(attempt, "No synthetic fixture records matched this search.", true);
  try {
    const scoped = scopeLeadBatch({ workspaceId, candidates: fixture.records,
      source: { kind: "licensed_provider_mock", reference: "Synthetic offline provider fixture",
        licenseRef: "synthetic-license-for-tests", permissionExpiresAt: expiry, attested: true } });
    const persisted = await persistBatch(client, scoped.accepted);
    const verification = await verifySyntheticRecords(client, workspaceId, scoped.accepted);
    revalidatePath("/product");
    return { attempt, message: `${persisted.inserted} synthetic leads added; ${scoped.duplicate_count + persisted.duplicates} duplicates skipped. Verification labels are simulated.`,
      inserted: persisted.inserted, duplicates: scoped.duplicate_count + persisted.duplicates,
      mock: true, verification };
  } catch (error) {
    revalidatePath("/product");
    return failed(attempt, error instanceof LeadImportError ? error.message : "The synthetic import stopped. Reload before retrying.", true);
  }
}
