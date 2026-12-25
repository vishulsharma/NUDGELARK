// Imported lead qualification. Inputs must come from tenant-scoped server
// queries, never from a model or the browser. Scope and expiry are checked
// again here so an accidentally overbroad query cannot contaminate a score.

export type QualificationInput = {
  workspace_id: string;
  profile: { workspace_id: string; services: string | null } | null;
  icp: {
    workspace_id: string;
    services: string | null;
    industries: string | null;
    regions: string | null;
    size_bands: string | null;
    sample_size: number;
  } | null;
  lead: {
    workspace_id: string;
    id: string;
    company: string;
    domain: string;
    service: string;
    brief: string | null;
    mock: boolean;
    verification_status: string;
    permission_expires_at: string;
    source_reference: string;
  };
  signals: readonly {
    workspace_id: string;
    lead_id: string;
    id: string;
    signal_kind: string;
    headline: string;
    evidence_reference: string;
    mock: boolean;
    observed_at: string;
    expires_at: string;
    permission_expires_at: string;
  }[];
  asOf: number;
};

export type QualificationEvidence = {
  id: string;
  label: string;
  text: string;
  mock: boolean;
  source_reference?: string;
};

export type QualificationReason = {
  id: "agency_service" | "icp_service" | "hiring_signal" | "news_signal" |
    "website_signal" | "email_verification";
  message: string;
  points: number;
  evidence_ids: string[];
};

type QualificationBaseline = {
  label: "possible_fit" | "needs_review" | "insufficient_evidence";
  score: number | null;
  reasons: QualificationReason[];
  unknowns: string[];
  evidence_ids: string[];
};

export type Qualification = {
  evidence: QualificationEvidence[];
  baseline: QualificationBaseline;
  ai: {
    state: "disabled" | "unavailable" | "budget_blocked" | "policy_blocked" | "accepted" | "rejected";
    proposal?: {
      prioritized_reason_ids: QualificationReason["id"][];
      evidence_ids: string[];
      observed_facts: QualificationEvidence[];
    };
  };
};

// IDs and deterministic decisions are enough for a model to prioritize
// evidence. Do not expose free-text leads, ICP fields, URLs, headlines,
// personal data, or an ability to execute actions. The model cannot set a
// score, fabricate prose, or change the underlying decision.
export type QualificationModelAdapter = (
  input: Readonly<{
    version: 1;
    baseline: {
      label: QualificationBaseline["label"];
      score: number;
      reasons: readonly Pick<QualificationReason, "id" | "points" | "evidence_ids">[];
      unknowns: readonly string[];
    };
    limits: { maximum_cost_microusd: number; maximum_output_tokens: number };
  }>,
  signal: AbortSignal,
) => Promise<unknown>;

// A trusted server adapter must atomically reserve the quoted worst-case
// cost from the workspace's durable allowance before invoking a provider.
// Failure/timeout/unknown outcome never refunds this reservation here.
export type QualificationBudgetReserve = (
  input: Readonly<{ workspace_id: string; maximum_cost_microusd: number }>,
  signal: AbortSignal,
) => Promise<boolean>;

type QualificationOptions = {
  enabled?: boolean;
  adapter?: QualificationModelAdapter;
  reserveBudget?: QualificationBudgetReserve;
  maximumCostMicrousd?: number;
  timeoutMs?: number;
};

const MAX_SIGNALS = 25;
const MAX_OUTPUT_TOKENS = 256;
const identifier = /^[a-zA-Z0-9_-]{1,100}$/;
const signalKinds = ["hiring", "news", "website"] as const;
type SignalKind = typeof signalKinds[number];

function bounded(value: unknown, maximum: number): string {
  return typeof value === "string"
    ? Array.from(value.trim().replace(/[\u0000-\u001f\u007f]/g, " ")).slice(0, maximum).join("")
    : "";
}

function normalized(value: string): string {
  return value.toLocaleLowerCase("en").replace(/\s+/g, " ").trim();
}

// An exact category is intentional. Do not treat a long description or
// instruction containing the category's name as proof of a service match.
function exactService(list: string, service: string): boolean {
  const requested = normalized(service);
  return requested.length >= 3 && list.split(/[,;\n]/).some((item) => normalized(item) === requested);
}

function activeExpiry(value: string, asOf: number): boolean {
  return Date.parse(value) > asOf;
}

function sourceAvailable(input: QualificationInput): boolean {
  return Number.isFinite(input.asOf) && identifier.test(input.workspace_id) &&
    identifier.test(input.lead.id) && input.lead.workspace_id === input.workspace_id &&
    Boolean(bounded(input.lead.source_reference, 500)) &&
    activeExpiry(input.lead.permission_expires_at, input.asOf);
}

function refusal(reason: string): Qualification {
  return {
    evidence: [],
    baseline: {
      score: null, label: "insufficient_evidence", reasons: [], evidence_ids: [],
      unknowns: [reason],
    },
    ai: { state: "disabled" },
  };
}

export function buildQualification(input: QualificationInput): Qualification {
  if (!sourceAvailable(input)) {
    return refusal("Lead source permission or workspace scope is unavailable.");
  }

  const { lead, workspace_id: workspaceId, asOf } = input;
  const evidence: QualificationEvidence[] = [];
  const reasons: QualificationReason[] = [];
  const unknowns = ["Lead industry, region and company size", "Budget, purchase intent and agency capacity"];
  const leadId = `lead:${lead.id}`;
  const icpId = `icp:${workspaceId}`;
  const profileId = `profile:${workspaceId}`;
  function addEvidence(id: string, label: string, rawText: unknown, max: number, mock = false, source?: string) {
    const value = bounded(rawText, max);
    if (value) {
      evidence.push({ id, label, text: value, mock,
        ...(source ? { source_reference: bounded(source, 1000) } : {}) });
    }
    return value;
  }
  function addReason(id: QualificationReason["id"], message: string, points: number, evidence_ids: string[]) {
    reasons.push({ id, message, points, evidence_ids });
  }

  addEvidence(`${leadId}:company`, "Lead company", lead.company, 120, lead.mock, lead.source_reference);
  const requested = addEvidence(`${leadId}:service`, "Requested service", lead.service,
    100, lead.mock, lead.source_reference);

  const profile = input.profile?.workspace_id === workspaceId ? input.profile : null;
  const icp = input.icp?.workspace_id === workspaceId &&
    Number.isInteger(input.icp.sample_size) && input.icp.sample_size >= 3 && input.icp.sample_size <= 500
    ? input.icp : null;
  const offered = addEvidence(`${profileId}:services`, "Agency services",
    profile?.services?.replace(/\r?\n/g, ","), 500);
  const targeted = addEvidence(`${icpId}:services`, "Saved ICP services",
    icp?.services?.replace(/\r?\n/g, ","), 500);
  if (!requested) unknowns.push("Requested service");
  if (!offered) unknowns.push("Agency service fit");
  if (!targeted) unknowns.push("ICP service fit");

  const agencyMatch = Boolean(requested && offered && exactService(offered, requested));
  const icpMatch = Boolean(requested && targeted && exactService(targeted, requested));
  if (requested && offered) {
    addReason("agency_service", agencyMatch
      ? "Requested service matches an exact agency service category."
      : "No exact agency service category matches the request.",
    agencyMatch ? 40 : 0, [`${profileId}:services`, `${leadId}:service`]);
  }
  if (requested && targeted) {
    addReason("icp_service", icpMatch
      ? "Requested service matches an exact service category in the saved customer pattern."
      : "No exact service category in the saved customer pattern matches the request.",
    icpMatch ? 30 : 0, [`${icpId}:services`, `${leadId}:service`]);
  }

  // One signal per kind can contribute points. Scope, permission and age
  // must still be valid as of this evaluation. Synthetic signals never
  // contribute to a real lead's score, and vice versa.
  const activeSignals = input.signals.filter((signal) =>
    signal.workspace_id === workspaceId && signal.lead_id === lead.id &&
    signal.mock === lead.mock && identifier.test(signal.id) &&
    (signalKinds as readonly string[]).includes(signal.signal_kind) &&
    Boolean(bounded(signal.headline, 300) && bounded(signal.evidence_reference, 1000)) &&
    Date.parse(signal.observed_at) <= asOf &&
    activeExpiry(signal.permission_expires_at, asOf) &&
    activeExpiry(signal.expires_at, asOf))
    .sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at) || a.id.localeCompare(b.id, "en"))
    .slice(0, MAX_SIGNALS);

  const seenSignalIds = new Set<string>();
  const signalByKind = new Map<SignalKind, typeof activeSignals[number]>();
  for (const signal of activeSignals) {
    if (seenSignalIds.has(signal.id)) continue;
    seenSignalIds.add(signal.id);
    const kind = signal.signal_kind as SignalKind;
    if (!signalByKind.has(kind)) signalByKind.set(kind, signal);
  }
  for (const kind of signalKinds) {
    const signal = signalByKind.get(kind);
    if (!signal) continue;
    const id = `signal:${signal.id}:kind`;
    // The category, not the free-form headline, is what earns points.
    addEvidence(id, "Active signal category", kind, 20, signal.mock, signal.evidence_reference);
    addReason(`${kind}_signal`, "An active, cited " + kind + " observation is recorded; it does not establish intent.",
      5, [id]);
  }
  if (!signalByKind.size) unknowns.push("No active cited signals available");

  const verification = ["valid", "invalid", "risky", "unknown"].includes(lead.verification_status)
    ? lead.verification_status : "unknown";
  if (verification !== "unknown") {
    const id = `${leadId}:verification`;
    addEvidence(id, lead.mock ? "Mock verification" : "Recorded email verification",
      verification, 20, lead.mock);
    addReason("email_verification", verification === "valid"
      ? "Recorded verification status is valid; this is not consent to contact."
      : "Recorded email verification is not valid.",
    verification === "valid" ? 15 : 0, [id]);
  } else {
    unknowns.push("Email verification");
  }

  const score = requested && offered && targeted
    ? reasons.reduce((sum, reason) => sum + reason.points, 0) : null;
  const label = score === null ? "insufficient_evidence"
    : agencyMatch && icpMatch && score >= 70 ? "possible_fit" : "needs_review";
  return {
    evidence,
    baseline: {
      score, label, reasons, unknowns, evidence_ids: [...new Set(reasons.flatMap((reason) => reason.evidence_ids))],
    },
    ai: { state: "disabled" },
  };
}

function validateProposal(value: unknown, result: Qualification): Qualification["ai"]["proposal"] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const proposal = value as Record<string, unknown>;
  if (Object.keys(proposal).length !== 2 ||
      !Array.isArray(proposal.prioritized_reason_ids) || !Array.isArray(proposal.evidence_ids)) return null;
  const { prioritized_reason_ids: reasonIds, evidence_ids: ids } = proposal;
  if (!reasonIds.length || reasonIds.length > result.baseline.reasons.length ||
      !ids.length || ids.length > result.baseline.evidence_ids.length ||
      !reasonIds.every((id) => typeof id === "string") || !ids.every((id) => typeof id === "string") ||
      new Set(reasonIds).size !== reasonIds.length || new Set(ids).size !== ids.length) return null;

  // Each prioritized reason must actually exist in the baseline, and the
  // proposed citations must cover exactly those reasons. A real ID alone
  // cannot support a different reason or a foreign claim.
  const selected = result.baseline.reasons.filter((reason) => reasonIds.includes(reason.id));
  if (selected.length !== reasonIds.length) return null;
  const expected = new Set(selected.flatMap((reason) => reason.evidence_ids));
  if (expected.size !== ids.length || ids.some((id) => !expected.has(id))) return null;
  const observed = result.evidence.filter((item) => expected.has(item.id));
  return {
    prioritized_reason_ids: reasonIds as QualificationReason["id"][],
    evidence_ids: ids,
    observed_facts: observed,
  };
}

export async function qualifyLead(input: QualificationInput, options: QualificationOptions = {}): Promise<Qualification> {
  const result = buildQualification(input);
  if (!options.enabled) return result;
  if (result.baseline.score === null || input.lead.mock) {
    return { ...result, ai: { state: "policy_blocked" } };
  }
  if (!options.adapter) return { ...result, ai: { state: "unavailable" } };
  const maxCost = options.maximumCostMicrousd;
  if (!options.reserveBudget || typeof maxCost !== "number" ||
      !Number.isSafeInteger(maxCost) || maxCost < 1) {
    return { ...result, ai: { state: "budget_blocked" } };
  }
  const controller = new AbortController();
  const timeoutMs = Number.isFinite(options.timeoutMs)
    ? Math.min(Math.max(options.timeoutMs!, 100), 5000) : 3000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reserved = false;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("qualification timeout"));
        controller.abort();
      }, timeoutMs);
    });
    reserved = await Promise.race([
      options.reserveBudget({ workspace_id: input.workspace_id, maximum_cost_microusd: maxCost }, controller.signal),
      deadline,
    ]);
    if (reserved !== true || controller.signal.aborted) {
      return { ...result, ai: { state: "budget_blocked" } };
    }
    const raw = await Promise.race([
      options.adapter({
        version: 1,
        baseline: {
          label: result.baseline.label,
          score: result.baseline.score,
          reasons: result.baseline.reasons.map(({ id, points, evidence_ids }) =>
            ({ id, points, evidence_ids: [...evidence_ids] })),
          unknowns: [...result.baseline.unknowns],
        },
        limits: { maximum_cost_microusd: maxCost, maximum_output_tokens: MAX_OUTPUT_TOKENS },
      }, controller.signal),
      deadline,
    ]);
    const proposal = validateProposal(raw, result);
    return { ...result, ai: proposal ? { state: "accepted", proposal } : { state: "rejected" } };
  } catch {
    return { ...result, ai: { state: reserved ? "unavailable" : "budget_blocked" } };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
