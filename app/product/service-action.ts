"use server";

import { revalidatePath } from "next/cache";
import { productClient } from "../../server/product";
import { isUuid } from "../../server/source-input";

function instant(raw: FormDataEntryValue | null) {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return null;
  const date = new Date(raw + ":00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 16) !== raw) return null;
  return date.toISOString();
}

export async function recordServiceReview(_: string, form: FormData) {
  const client = await productClient();
  if (!client || !(await client.auth.getUser()).data.user) return "Sign in to review this opportunity.";
  const id = String(form.get("id"));
  const revision = String(form.get("revision"));
  const checked = instant(form.get("checked"));
  const expires = instant(form.get("expires"));
  const evidence = String(form.get("evidence") ?? "").trim();
  const names = form.getAll("service");
  const states = form.getAll("state");
  if (!isUuid(id) || !/^\d{1,9}$/.test(revision) || !checked || !expires ||
      evidence.length < 3 || evidence.length > 500 || !names.length || names.length > 20 ||
      names.length !== states.length || form.get("attested") !== "yes")
    return "Check the services, evidence and dates.";
  const items = names.map((name, i) => ({ name: String(name).trim(), status: String(states[i]) }));
  const { error, data } = await client.rpc("record_service_review", {
    target_id: id, expected_revision: Number(revision), evidence, checked_at: checked, expires_at: expires, items,
  });
  if (error || data !== Number(revision) + 1)
    return "Review could not be saved. Check service names and dates, then reload to confirm access and the latest revision.";
  revalidatePath("/product");
  return "";
}
