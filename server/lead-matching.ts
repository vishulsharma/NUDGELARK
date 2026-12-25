import "server-only";

import { evaluateLeadMatch } from "./lead-matching-core";
import type { LeadMatchInput, LeadModelAdapter } from "./lead-matching-core";

export type { LeadMatch, LeadMatchInput, LeadModelAdapter, ModelProposal } from "./lead-matching-core";

// Backward-compatible server entry point. Manual opportunities remain
// deterministic even when the retired model flag or adapter is supplied.
export function matchLead(input: LeadMatchInput, adapter?: LeadModelAdapter) {
  return evaluateLeadMatch(input, {
    enabled: process.env.NUDGELARK_AI_MATCHING === "enabled",
    adapter,
  });
}
