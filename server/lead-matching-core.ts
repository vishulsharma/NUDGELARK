// Pure matching logic. The server entry point in lead-matching.ts owns the
// environment switch; keeping this module pure lets fixtures exercise refusals.
export type LeadMatchInput = {
  profile: { services: string | null; target_customers: string | null };
  opportunity: {
    id: string;
    company: string;
    title: string;
    service: string;
    brief: string;
  };
};

export type MatchEvidence = {
  id: "profile.services" | "profile.target_customers" | "opportunity.company" |
    "opportunity.title" | "opportunity.service" | "opportunity.brief";
  text: string;
};

export type FitLabel = "possible_fit" | "needs_review" | "insufficient_evidence";

export type LeadMatch = {
  evidence: MatchEvidence[];
  baseline: {
    label: FitLabel;
    explanation: string;
    evidence_ids: MatchEvidence["id"][];
    unknowns: string[];
  };
  ai: {
    state: "disabled" | "unavailable" | "accepted" | "rejected";
    proposal?: ModelProposal;
  };
};

export type ModelProposal = {
  label: FitLabel;
  fit_explanation: string;
  observed_facts: { quote: string; evidence_id: MatchEvidence["id"] }[];
  unknowns: string[];
};

export type LeadModelAdapter = (
  input: Readonly<{ version: 1; evidence: readonly MatchEvidence[] }>,
  signal: AbortSignal,
) => Promise<unknown>;

const evidenceFields = [
  ["profile.services", "services", 300],
  ["profile.target_customers", "target_customers", 300],
  ["opportunity.company", "company", 120],
  ["opportunity.title", "title", 160],
  ["opportunity.service", "service", 120],
  ["opportunity.brief", "brief", 1200],
] as const;

function bounded(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.trim().replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max)
    : "";
}

function makeEvidence(input: LeadMatchInput): MatchEvidence[] {
  return evidenceFields.flatMap(([id, field, max]) => {
    const source = id.startsWith("profile.") ? input.profile : input.opportunity;
    const value = bounded(source[field as keyof typeof source], max);
    return value ? [{ id, text: value }] : [];
  });
}

function phrase(value: string): string {
  return value.toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function hasService(profile: string, service: string): boolean {
  const sought = phrase(service);
  return sought.length >= 3 && (` ${phrase(profile)} `).includes(` ${sought} `);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validateProposal(value: unknown, evidence: MatchEvidence[]): ModelProposal | null {
  const allowedKeys = new Set(["label", "fit_explanation", "observed_facts", "unknowns"]);
  if (!isRecord(value) || !["possible_fit", "needs_review", "insufficient_evidence"].includes(String(value.label)) ||
      Object.keys(value).some((key) => !allowedKeys.has(key)) ||
      typeof value.fit_explanation !== "string" || value.fit_explanation.trim().length < 10 ||
      value.fit_explanation.length > 500 || !Array.isArray(value.observed_facts) ||
      value.observed_facts.length < 1 || value.observed_facts.length > 4 ||
      !Array.isArray(value.unknowns) || value.unknowns.length > 4) return null;

  const byId = new Map(evidence.map((item) => [item.id, item.text]));
  const facts: ModelProposal["observed_facts"] = [];
  for (const fact of value.observed_facts) {
    if (!isRecord(fact) || typeof fact.evidence_id !== "string" ||
        Object.keys(fact).some((key) => key !== "quote" && key !== "evidence_id") ||
        typeof fact.quote !== "string" || fact.quote.length < 3 || fact.quote.length > 200) return null;
    const evidenceText = byId.get(fact.evidence_id as MatchEvidence["id"]);
    if (!evidenceText?.includes(fact.quote)) return null;
    facts.push({ quote: fact.quote, evidence_id: fact.evidence_id as MatchEvidence["id"] });
  }
  if (!value.unknowns.every((item: unknown) => typeof item === "string" && item.trim().length > 0 && item.length <= 160)) return null;
  return {
    label: value.label as FitLabel,
    fit_explanation: value.fit_explanation.trim(),
    observed_facts: facts,
    unknowns: value.unknowns.map((item: string) => item.trim()),
  };
}

export async function evaluateLeadMatch(
  input: LeadMatchInput,
  options: { enabled?: boolean; adapter?: LeadModelAdapter; timeoutMs?: number } = {},
): Promise<LeadMatch> {
  const evidence = makeEvidence(input);
  const service = evidence.find((item) => item.id === "opportunity.service")?.text ?? "";
  const services = evidence.find((item) => item.id === "profile.services")?.text ?? "";
  const matched = hasService(services, service);
  const baseline: LeadMatch["baseline"] = !services || !service
    ? { label: "insufficient_evidence", explanation: "Agency or opportunity service is missing.", evidence_ids: [], unknowns: ["Service fit", "Customer fit", "Budget and capacity"] }
    : matched
      ? { label: "possible_fit", explanation: "The opportunity service appears in the agency services. Review the brief and customer fit manually.", evidence_ids: ["profile.services", "opportunity.service"], unknowns: ["Customer fit", "Budget and capacity"] }
      : { label: "needs_review", explanation: "No exact service match was found in the agency profile. Review service fit manually.", evidence_ids: ["profile.services", "opportunity.service"], unknowns: ["Service fit", "Customer fit", "Budget and capacity"] };

  const result: LeadMatch = { evidence, baseline, ai: { state: "disabled" } };
  if (!options.enabled) return result;
  if (!options.adapter) return { ...result, ai: { state: "unavailable" } };

  const controller = new AbortController();
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 3000, 100), 5000);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const modelResult = await Promise.race([
      options.adapter({ version: 1, evidence }, controller.signal),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => { controller.abort(); reject(new Error("model timeout")); }, timeoutMs);
      }),
    ]);
    const proposal = validateProposal(modelResult, evidence);
    return { ...result, ai: proposal ? { state: "accepted", proposal } : { state: "rejected" } };
  } catch {
    return { ...result, ai: { state: "unavailable" } };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
