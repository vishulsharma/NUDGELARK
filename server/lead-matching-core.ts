// Pure legacy manual-opportunity matching. Its optional model path is
// intentionally inert; imported lead qualification owns model policy.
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

  // Manual opportunities lack the scoped ICP, lead permission and budget
  // reservation contract of imported lead qualification. Keep this legacy
  // path deterministic even if a caller supplies the old enabled flag or
  // adapter. No model may run until its replacement enforces those boundaries.
  return {
    evidence,
    baseline,
    ai: { state: options.enabled ? "unavailable" : "disabled" },
  };
}
