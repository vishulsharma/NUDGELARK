"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { productClient } from "../../server/product";
import { isUuid } from "../../server/source-input";

async function signedInClient() {
  const client = await productClient();
  if (!client) return null;
  const { data, error } = await client.auth.getUser();
  return !error && data.user ? client : null;
}

export async function saveDiscoveryBrief(form: FormData) {
  const service = form.get("discovery_service");
  const freshness = form.get("discovery_freshness");
  if (typeof service !== "string" || !["Website redesign", "Search optimization"].includes(service) ||
      typeof freshness !== "string" || !["1", "7", "14"].includes(freshness)) {
    redirect("/product?notice=discovery-invalid#offline-discovery");
  }
  const client = await signedInClient();
  if (!client) redirect("/product?notice=sign-in");
  const { error } = await client.rpc("save_offline_discovery_brief", {
    target_service: service, target_freshness: Number(freshness),
  });
  if (error) redirect("/product?notice=discovery-error#offline-discovery");
  redirect("/product?notice=discovery-saved#offline-discovery");
}

export async function setDiscoveryEnabled(form: FormData) {
  const enabled = form.get("discovery_enabled");
  if (enabled !== "yes" && enabled !== "no") redirect("/product?notice=discovery-invalid#offline-discovery");
  const client = await signedInClient();
  if (!client) redirect("/product?notice=sign-in");
  const { error } = await client.rpc("set_offline_discovery_enabled", { target_enabled: enabled === "yes" });
  if (error) redirect("/product?notice=discovery-error#offline-discovery");
  redirect("/product#offline-discovery");
}

export async function scanDiscoveryIfDue() {
  const client = await signedInClient();
  if (!client) return false;
  const { data, error } = await client.rpc("run_due_offline_discovery");
  if (!error && data === true) revalidatePath("/product");
  return !error;
}

export async function acceptDiscoveryLead(form: FormData) {
  const id = form.get("candidate_id");
  if (typeof id !== "string" || !isUuid(id)) redirect("/product?notice=discovery-invalid#offline-discovery");
  const client = await signedInClient();
  if (!client) redirect("/product?notice=sign-in");
  const { data, error } = await client.rpc("accept_offline_discovery", { candidate_id: id });
  if (error || typeof data !== "string" || !isUuid(data)) {
    redirect("/product?notice=discovery-error#offline-discovery");
  }
  redirect("/product?notice=discovery-accepted#discovery-lead-" + data);
}
