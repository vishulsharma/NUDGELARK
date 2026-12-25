import "server-only";

import { evaluateLeadMatch } from "./lead-matching-core";
import type { LeadMatchInput, LeadModelAdapter } from "./lead-matching-core";

export type { LeadMatch, LeadMatchInput, LeadModelAdapter, ModelProposal } from "./lead-matching-core";

// A future provider adapter must be passed from trusted server code. The flag
// alone never triggers a call, and no credentials or provider client live here.
export function matchLead(input: LeadMatchInput, adapter?: LeadModelAdapter) {
  return evaluateLeadMatch(input, {
    enabled: process.env.NUDGELARK_AI_MATCHING === "enabled",
    adapter,
  });
}
