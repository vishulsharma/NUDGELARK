import "server-only";
import type { QualificationBudgetReserve } from "./lead-qualification-core";
import { productClient } from "./product";

// User-session RPC; does not require a service-role key. Failure or an
// unknown result blocks the provider, but a reservation may have committed.
// Never retry or refund automatically. No live model is wired to this helper.
export const reserveQualificationBudget: QualificationBudgetReserve = async (
  { workspace_id, maximum_cost_microusd }, signal,
) => {
  if (signal.aborted || !Number.isSafeInteger(maximum_cost_microusd) || maximum_cost_microusd < 1)
    return false;
  const client = await productClient();
  if (!client || signal.aborted) return false;
  const { data, error } = await client.rpc("reserve_ai_budget", {
    workspace_id,
    maximum_cost_microusd,
  }).abortSignal(signal);
  return !signal.aborted && !error && data === true;
};
