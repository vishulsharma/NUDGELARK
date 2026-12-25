import "server-only";
import { productClient } from "./product";
import { isUuid, type Keyring, type Provider } from "./mailbox-provider-core";
import { hasRecentAuthentication } from "./fresh-auth";
import type { PilotRuntime } from "./mailbox-pilot-core";

export function mailboxSiteOrigin(): string | null {
  try {
    const url=new URL(process.env.NUDGELARK_SITE_URL??"");
    if(url.username||url.password||url.pathname!=="/"||url.search||url.hash||
      !(url.protocol==="https:"||(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname))))return null;
    return url.origin;
  }catch{return null;}
}
export async function mailboxPilotRuntime(provider:Provider, requireFresh=false):Promise<PilotRuntime|null> {
  // Independent environment enable, DB allowlist, owner session and capability.
  // No access to a connected ChatGPT mailbox or automatically discovered secret.
  if(process.env.NUDGELARK_MAILBOX_PILOT_ENABLED!=="1")return null;
  const workspace=process.env.NUDGELARK_MAILBOX_PILOT_WORKSPACE_ID, origin=mailboxSiteOrigin();
  const prefix=provider==="gmail"?"GMAIL":"OUTLOOK";
  const clientId=process.env[`NUDGELARK_${prefix}_CLIENT_ID`],clientSecret=process.env[`NUDGELARK_${prefix}_CLIENT_SECRET`];
  const capability=process.env[`NUDGELARK_${prefix}_PILOT_CAPABILITY`];
  if(!isUuid(workspace)||!origin||!clientId||!clientSecret||!capability||!(/^[A-Za-z0-9_-]{43,128}$/.test(capability)))return null;
  let keys:Keyring;
  try {
    keys=JSON.parse(process.env.NUDGELARK_MAILBOX_KEYRING??"") as Keyring;
    if(!keys?.current||!keys.keys||!(/^[A-Za-z0-9_-]{43}$/.test(keys.keys[keys.current]??"")))return null;
  }catch{return null;}
  const client=await productClient();if(!client)return null;
  const {data:auth,error:authError}=await client.auth.getUser();if(authError||!auth.user)return null;
  const {data:verified,error:claimsError}=await client.auth.getClaims();
  const claims=verified?.claims;
  if(claimsError||!claims||claims.sub!==auth.user.id||!isUuid(claims.session_id)||
    (requireFresh&&!hasRecentAuthentication(claims,auth.user.id)))return null;
  const {data,error}=await client.from("agency_memberships").select("workspace_id,role").eq("user_id",auth.user.id).eq("active",true);
  if(error||data?.length!==1||data[0].role!=="owner"||data[0].workspace_id!==workspace)return null;
  return {workspace,sessionId:claims.session_id,config:{provider,clientId,clientSecret,redirectUri:`${origin}/product/mailboxes/callback/${provider}`},keys,
    sendAllowed:process.env.NUDGELARK_MAILBOX_PILOT_SEND_ENABLED==="1",fetcher:fetch,
    rpc:async(operation,payload)=>{
      const {data,error}=await client.rpc("mailbox_pilot",{workspace_id:workspace,provider,capability,operation,payload}).abortSignal(AbortSignal.timeout(8000));
      if(error||!data||typeof data!=="object"||Array.isArray(data))throw new Error("Mailbox pilot policy or storage unavailable");
      return data as Record<string,unknown>;
    }};
}
