import type { Adapter } from "./inbox-response-core";

// Explicitly opted-in candidate provider. No user email, message body, workspace
// identifier, recipient or free-form prompt is sent. No tools or side effects.
// The caller must reserve the approved worst-case cost before invoking this.
export function openAIRecipeAdapter(config:{apiKey:string; model:string}, fetcher:typeof fetch):Adapter {
  if(!config.apiKey||!/^[a-zA-Z0-9._:-]{1,100}$/.test(config.model))throw new Error("Model project unavailable");
  return async (input,signal)=>{
    const response=await fetcher("https://api.openai.com/v1/responses",{
      method:"POST",redirect:"error",cache:"no-store",signal,
      headers:{Authorization:`Bearer ${config.apiKey}`,"Content-Type":"application/json"},
      body:JSON.stringify({model:config.model,store:false,tools:[],max_output_tokens:input.maximum_output_tokens,
        input:[{role:"developer",content:"Select a response recipe from the provided enum. Return only the recipe key. Do not invent prose or take actions."},
          {role:"user",content:JSON.stringify({intent:input.intent,allowed_recipes:input.allowed_recipes})}],
        text:{format:{type:"json_schema",name:"inbox_recipe",strict:true,schema:{type:"object",properties:{template_key:{type:"string",enum:input.allowed_recipes}},required:["template_key"],additionalProperties:false}}}}),
    });
    if(!response.ok){await response.body?.cancel().catch(()=>{});throw new Error("Model unavailable");}
    const reader=response.body?.getReader();if(!reader)throw new Error("Model response unavailable");
    const chunks:Uint8Array[]=[];let size=0;
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32000){await reader.cancel();throw new Error("Model response too large");}chunks.push(value);}
    const value=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(value?.status!=="completed"||!Array.isArray(value.output)||value.output.length!==1)throw new Error("Model response incomplete");
    const message=value.output[0];
    if(message?.type!=="message"||message.role!=="assistant"||!Array.isArray(message.content)||message.content.length!==1||
      message.content[0]?.type!=="output_text"||typeof message.content[0].text!=="string"||message.content[0].text.length>256)throw new Error("Model output rejected");
    // suggestInboxResponse independently validates the exact one-key enum.
    return JSON.parse(message.content[0].text) as unknown;
  };
}
