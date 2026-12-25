// Pure milestone-3 intake logic. The caller must derive workspaceId from Auth,
// verify source rights, and enforce the same dedupe keys in tenant-scoped storage.
export class LeadImportError extends Error {}

export type LeadCandidate = {
  company: string;
  domain: string;
  service: string;
  brief: string | null;
  contact_email: string | null;
  provider_record_id?: string;
};

export type ScopedLead = LeadCandidate & {
  workspace_id: string;
  identity_key: string;
  email_key: string | null;
  source_key: string | null;
  source_kind: "agency_csv" | "licensed_provider_mock";
  source_reference: string;
  license_ref: string | null;
  permission_expires_at: string;
  mock: boolean;
};

const MAX_BYTES = 256 * 1024;
const MAX_ROWS = 500;
const MAX_FIELD = 2000;
const allowedColumns = ["company", "domain", "service", "brief", "contact_email"];
const requiredColumns = ["company", "domain", "service"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function rowsFromCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === "," || char === "\n" || char === "\r") {
      row.push(field); field = ""; closed = false;
      if (char !== ",") {
        if (row.some((part) => part.trim())) rows.push(row);
        row = [];
        if (char === "\r" && csv[i + 1] === "\n") i++;
      }
    } else if (char === '"' && field === "" && !closed) quoted = true;
    else if (closed && char !== " " && char !== "\t")
      throw new LeadImportError("Unexpected text after a quoted CSV value.");
    else if (char === '"') throw new LeadImportError("Malformed CSV quote.");
    else field += char;
    if (field.length > MAX_FIELD + 20) throw new LeadImportError("A CSV value is too long.");
    if (rows.length > MAX_ROWS + 1) throw new LeadImportError("Use at most 500 lead rows.");
  }
  if (quoted) throw new LeadImportError("A quoted CSV value is not closed.");
  row.push(field);
  if (row.some((part) => part.trim())) rows.push(row);
  return rows;
}

function cleaned(value: unknown, max: number, name: string): string {
  if (typeof value !== "string") throw new LeadImportError(`${name} must be text.`);
  const result = value.trim().replace(/\s+/g, " ");
  if (result.length > max || /[\u0000-\u001f\u007f]/.test(result))
    throw new LeadImportError(`${name} is too long or contains control characters.`);
  if (/^[=+\-@]/.test(result) && name !== "contact_email")
    throw new LeadImportError(`${name} cannot start with a spreadsheet formula character.`);
  return result;
}

export function normalizeDomain(value: string): string {
  const input = value.trim();
  if (input.length > 300 || /[\s\\]/.test(input)) throw new LeadImportError("Invalid company domain.");
  let url: URL;
  try { url = new URL(input.includes("://") ? input : `https://${input}`); }
  catch { throw new LeadImportError("Invalid company domain."); }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash)
    throw new LeadImportError("Use a company domain or HTTPS homepage URL.");
  const domain = url.hostname.toLowerCase().replace(/^www\./, "");
  // URL canonicalizes IPv4 literals to dotted decimal. IPv6 literals also
  // fail the DNS label check below. Keep this parser usable in the browser.
  const ipv4Literal = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(domain);
  if (domain.length > 253 || !domain.includes(".") || ipv4Literal || domain.split(".").some((part) =>
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)))
    throw new LeadImportError("Invalid company domain.");
  return domain;
}

function normalizeCandidate(row: Record<string, string>): LeadCandidate {
  const company = cleaned(row.company ?? "", 120, "company");
  const domain = normalizeDomain(row.domain ?? "");
  const service = cleaned(row.service ?? "", 100, "service");
  const brief = cleaned(row.brief ?? "", 2000, "brief") || null;
  const contact_email = cleaned(row.contact_email ?? "", 254, "contact_email").toLowerCase() || null;
  if (company.length < 2 || service.length < 2) throw new LeadImportError("Company and service need at least two characters.");
  if (contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email))
    throw new LeadImportError("Invalid contact email.");
  return { company, domain, service, brief, contact_email };
}

export function parseLeadCsv(csv: string): LeadCandidate[] {
  if (new TextEncoder().encode(csv).byteLength > MAX_BYTES)
    throw new LeadImportError("The CSV must be 256 KB or smaller.");
  const rows = rowsFromCsv(csv.replace(/^\uFEFF/, ""));
  if (rows.length < 2) throw new LeadImportError("Provide a header and at least one lead row.");
  const headers = rows.shift()!.map((part) => part.trim().toLowerCase());
  if (new Set(headers).size !== headers.length ||
      !requiredColumns.every((name) => headers.includes(name)) ||
      headers.some((name) => !allowedColumns.includes(name)))
    throw new LeadImportError("Use company, domain, service and optional brief or contact_email columns only.");
  if (rows.length > MAX_ROWS) throw new LeadImportError("Use at most 500 lead rows.");
  return rows.map((row, index) => {
    if (row.length !== headers.length) throw new LeadImportError(`Row ${index + 2} has the wrong number of columns.`);
    return normalizeCandidate(Object.fromEntries(headers.map((name, i) => [name, row[i]])));
  });
}

export function scopeLeadBatch(input: {
  workspaceId: string;
  candidates: LeadCandidate[];
  source: { kind: "agency_csv" | "licensed_provider_mock"; reference: string; licenseRef?: string; permissionExpiresAt: string; attested: boolean };
  existingIdentityKeys?: ReadonlySet<string>;
  existingSourceKeys?: ReadonlySet<string>;
  now?: Date;
}): { accepted: ScopedLead[]; duplicate_count: number } {
  if (!uuid.test(input.workspaceId)) throw new LeadImportError("A workspace is required.");
  if (!["agency_csv", "licensed_provider_mock"].includes(input.source.kind) ||
      !input.source.attested || input.source.reference.trim().length < 3 ||
      input.source.reference.trim().length > 500)
    throw new LeadImportError("Source permission and a reference are required.");
  if (input.source.kind === "licensed_provider_mock" && input.source.licenseRef !== "synthetic-license-for-tests")
    throw new LeadImportError("The mock provider requires its synthetic test license reference.");
  const expiry = new Date(input.source.permissionExpiresAt);
  if (!Number.isFinite(expiry.getTime()) || expiry <= (input.now ?? new Date()))
    throw new LeadImportError("Source permission has expired.");
  if (input.candidates.length > MAX_ROWS) throw new LeadImportError("Use at most 500 lead rows.");
  const seen = new Set(input.existingIdentityKeys ?? []);
  const seenSources = new Set(input.existingSourceKeys ?? []);
  const accepted: ScopedLead[] = [];
  let duplicate_count = 0;
  for (const candidate of input.candidates) {
    const normalized = normalizeCandidate(candidate as Record<string, string>);
    const identity_key = normalized.contact_email
      ? `${input.workspaceId.toLowerCase()}:email:${normalized.contact_email}`
      : `${input.workspaceId.toLowerCase()}:domain:${normalized.domain}`;
    const providerId = candidate.provider_record_id;
    if (input.source.kind === "licensed_provider_mock" && (!providerId || !/^[a-z0-9_-]{3,80}$/i.test(providerId)))
      throw new LeadImportError("Mock provider records need a stable ID.");
    if (input.source.kind === "agency_csv" && providerId)
      throw new LeadImportError("CSV rows cannot claim a provider record ID.");
    const email_key = normalized.contact_email ? identity_key : null;
    const source_key = providerId ? `${input.workspaceId.toLowerCase()}:${input.source.kind}:${providerId}` : null;
    if (seen.has(identity_key) || (source_key && seenSources.has(source_key))) { duplicate_count++; continue; }
    seen.add(identity_key);
    if (source_key) seenSources.add(source_key);
    accepted.push({ ...normalized, provider_record_id: providerId,
      workspace_id: input.workspaceId.toLowerCase(), identity_key, email_key, source_key,
      source_kind: input.source.kind, source_reference: input.source.reference.trim(),
      license_ref: input.source.kind === "licensed_provider_mock" ? input.source.licenseRef! : null,
      permission_expires_at: expiry.toISOString(), mock: input.source.kind === "licensed_provider_mock" });
  }
  return { accepted, duplicate_count };
}
