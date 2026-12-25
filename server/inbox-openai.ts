import "server-only";
import { openAIRecipeAdapter } from "./inbox-openai-core";
import type { Options } from "./inbox-response-core";
import { productClient } from "./product";
import { hasRecentAuthentication } from "./fresh-auth";

export function inboxAIConfigured(workspace:string) {
  const max=Number(process.env.NUDGELARK_INBOX_AI_MAX_COST_MICROUSD);
  return process.env.NUDGELARK_INBOX_AI_ENABLED==="1"&&process.env.NUDGELARK_INBOX_AI_WORKSPACE_ID===workspace&&
    Boolean(process.env.NUDGELARK_INBOX_OPENAI_API_KEY)&&/^[a-zA-Z0-9._:-]{1,100}$/.test(process.env.NUDGELARK_INBOX_OPENAI_MODEL??"")&&
    Number.isSafeInteger(max)&&max>0;
}
export function inboxModelOptions(workspace:string,message:string,previous:string|null,request:string):Options|null {
  if(!inboxAIConfigured(workspace))return null;
  return {enabled:true,maximumCostMicrousd:Number(process.env.NUDGELARK_INBOX_AI_MAX_COST_MICROUSD),timeoutMs:5000,
    adapter:openAIRecipeAdapter({apiKey:process.env.NUDGELARK_INBOX_OPENAI_API_KEY!,model:process.env.NUDGELARK_INBOX_OPENAI_MODEL!},fetch),
    reserveBudget:async({workspace_id,maximum_cost_microusd},signal)=>{
      if(workspace_id!==workspace||signal.aborted)return false;
      const client=await productClient();if(!client||signal.aborted)return false;
      const {data:auth,error:authError}=await client.auth.getUser();
      const {data:verified,error:claimsError}=await client.auth.getClaims();
      if(authError||claimsError||!auth.user||!hasRecentAuthentication(verified?.claims,auth.user.id)||signal.aborted)return false;
      const {data,error}=await client.rpc("reserve_inbox_model_recipe",{message_id:message,previous_id:previous,request_id:request,maximum_cost_microusd}).abortSignal(signal);
      return !signal.aborted&&!error&&data===true;
    }};
}
