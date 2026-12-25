// A deliberately constrained mock AI proposal interface. The database owns the
// actual vetted wording. A model may choose a recipe but cannot invent prose,
// recipient addresses, claims, consent, or actions.
export type InboxIntent = "positive" | "negative" | "unsubscribe" | "suspected_unsubscribe" | "out_of_office" | "needs_review";
export type ResponseRecipe = "positive_next_step" | "positive_details" | "negative_ack" | "negative_brief";
const recipes: Record<"positive" | "negative", readonly ResponseRecipe[]> = {
  positive: ["positive_next_step", "positive_details"],
  negative: ["negative_ack", "negative_brief"],
};
type Context = { workspace_id: string; intent: InboxIntent; mock: boolean };
export type Adapter = (input: { version: 1; intent: "positive" | "negative"; allowed_recipes: readonly ResponseRecipe[]; maximum_output_tokens: 32; maximum_cost_microusd: number }, signal: AbortSignal) => Promise<unknown>;
type Reserve = (input: {workspace_id: string; maximum_cost_microusd: number}, signal: AbortSignal) => Promise<boolean>;
export type Options = { alternative?: boolean; enabled?: boolean; adapter?: Adapter; reserveBudget?: Reserve; maximumCostMicrousd?: number; timeoutMs?: number };
type Proposal = { recipe: ResponseRecipe | null; state: "offline_template" | "model_selected" | "policy_blocked" | "unavailable" | "budget_blocked" | "rejected" };
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function suggestInboxResponse(context: Context, options: Options = {}): Promise<Proposal> {
  if (!context.mock || !uuid.test(context.workspace_id) || (context.intent!=="positive" && context.intent!=="negative"))
    return {recipe:null,state:"policy_blocked"};
  const allowed=recipes[context.intent];
  const fallback=allowed[options.alternative?1:0];
  if (!options.enabled) return {recipe:fallback,state:"offline_template"};
  if (!options.adapter) return {recipe:null,state:"unavailable"};
  const maxCost=options.maximumCostMicrousd;
  if (!options.reserveBudget || typeof maxCost!=="number" || !Number.isSafeInteger(maxCost) || maxCost<1)
    return {recipe:null,state:"budget_blocked"};
  const timeoutMs=Number.isFinite(options.timeoutMs)?Math.max(100,Math.min(options.timeoutMs!,5000)):3000;
  const controller=new AbortController();
  let timer: ReturnType<typeof setTimeout>|undefined;
  let reserved=false;
  try {
    const deadline=new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>{controller.abort();reject(new Error("Inbox proposal deadline"));},timeoutMs);
    });
    reserved=await Promise.race([options.reserveBudget({workspace_id:context.workspace_id,maximum_cost_microusd:maxCost},controller.signal),deadline]);
    if(reserved!==true || controller.signal.aborted) return {recipe:null,state:"budget_blocked"};
    // No raw reply, customer name, email, workspace identifier or credentials
    // cross the adapter boundary. Only these bounded enumerated inputs.
    const value=await Promise.race([options.adapter({version:1,intent:context.intent,allowed_recipes:[...allowed],
      maximum_output_tokens:32,maximum_cost_microusd:maxCost},controller.signal),deadline]);
    if(!value || typeof value!=="object" || Array.isArray(value) || Object.keys(value).length!==1 ||
      !Object.prototype.hasOwnProperty.call(value,"template_key")) return {recipe:null,state:"rejected"};
    const key=(value as Record<string,unknown>).template_key;
    if(typeof key!=="string" || !allowed.includes(key as ResponseRecipe)) return {recipe:null,state:"rejected"};
    return {recipe:key as ResponseRecipe,state:"model_selected"};
  } catch {
    return {recipe:null,state:reserved?"unavailable":"budget_blocked"};
  } finally { if(timer) clearTimeout(timer); }
}
