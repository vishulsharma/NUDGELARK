"use server";

import { redirect } from "next/navigation";
import { productClient } from "../../server/product";
import { analyzeCustomerCsv, IcpCsvError, SYNTHETIC_CUSTOMER_CSV } from "../../server/customer-icp-core";

export type IcpFormState = { attempt: number; message: string };

function field(form: FormData, name: string): string {
  const raw = form.get(name);
  return typeof raw === "string" ? raw.trim() : "";
}

export async function saveCustomerIcp(previous: IcpFormState, form: FormData): Promise<IcpFormState> {
  const attempt = Number.isSafeInteger(previous?.attempt) && previous.attempt >= 0
    ? previous.attempt + 1 : 1;
  const client = await productClient();
  if (!client) redirect("/product?notice=configure");
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/product?notice=sign-in");
  const { data: memberships, error: membershipError } = await client.from("agency_memberships")
    .select("workspace_id, role").eq("user_id", auth.user.id).eq("active", true);
  if (membershipError || memberships?.length !== 1 ||
      !["owner", "editor"].includes(memberships[0].role))
    redirect("/product?notice=access-denied");

  const file = form.get("customer_csv");
  if (!(file instanceof File) || file.size === 0 || file.size > 256 * 1024)
    return { attempt, message: "Choose a CSV file no larger than 256 KB." };
  let analysis;
  try {
    const csv = await file.text();
    if (csv.trim() === SYNTHETIC_CUSTOMER_CSV.trim())
      return { attempt, message: "The synthetic sample is for preview only. Select your own customer CSV." };
    analysis = analyzeCustomerCsv(csv);
  } catch (error) {
    return { attempt, message: error instanceof IcpCsvError ? error.message : "The CSV could not be read." };
  }

  const name = field(form, "name");
  const industries = field(form, "industries");
  const regions = field(form, "regions");
  const services = field(form, "services");
  const size_bands = field(form, "size_bands");
  if (name.length < 2 || name.length > 100 ||
      [industries, regions, services, size_bands].some((item) => item.length > 500))
    return { attempt, message: "Use a name of 2–100 characters and keep each description within 500 characters." };

  const payload = {
    name, industries: industries || null, regions: regions || null,
    services: services || null, size_bands: size_bands || null,
    sample_size: analysis.sample_size,
    source_evidence: analysis.source_evidence,
  };
  const workspaceId = memberships[0].workspace_id;
  const { data: existing, error: lookupError } = await client.from("agency_icps")
    .select("workspace_id").eq("workspace_id", workspaceId).maybeSingle();
  if (lookupError) return { attempt, message: "The saved customer pattern could not be checked. Try again." };
  const { data, error } = existing
    ? await client.from("agency_icps").update(payload).eq("workspace_id", workspaceId)
      .select("workspace_id").single()
    : await client.from("agency_icps").insert({ workspace_id: workspaceId, ...payload })
      .select("workspace_id").single();
  if (error || !data) return { attempt, message: "The customer pattern could not be saved. Your CSV remains on this device; try again." };
  redirect("/product?notice=icp-saved");
}
