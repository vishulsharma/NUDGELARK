import { randomUUID } from "node:crypto";
import { authorizationUrl, checkedTokens, exchangeCode, isUuid, mailboxIdentity, newOAuthState, normalizedEmail,
  PilotError, refreshTokens, seal, stateHash, submitSelfTest, syncPage, TEST_BODY, TEST_SUBJECT, tokenContext, unseal, validState,
  type Cursor, type Fetcher, type Keyring, type OAuthConfig, type Provider } from "./mailbox-provider-core";

// The RPC is a server-held capability + verified owner session boundary.
// A caller cannot supply OAuth identities, credentials, recipient or provider
// URL through browser input. All remote calls use fixed provider adapters.
export type PilotRpc = (op:string,payload:Record<string,unknown>)=>Promise<Record<string,unknown>>;
export type PilotRuntime = {workspace:string; sessionId:string; config:Omit<OAuthConfig,"send">; keys:Keyring; sendAllowed:boolean; rpc:PilotRpc; fetcher:Fetcher};
const context=(r:PilotRuntime,id:string,purpose:"token"|"verifier")=>tokenContext(r.workspace,r.config.provider,id,purpose);
const requireId=(value:unknown)=>{if(!isUuid(value))throw new PilotError("protocol");return value;};
const cipher=(value:unknown)=>{if(typeof value!=="string")throw new PilotError("protocol");return value;};

export async function beginMailboxOAuth(r:PilotRuntime, requestSend:boolean):Promise<string> {
  if (requestSend&&!r.sendAllowed)throw new PilotError("configuration");
  const s=newOAuthState();
  const result=await r.rpc("begin",{id:s.id,session_id:requireId(r.sessionId),state_hash:stateHash(s.state),send_scope:requestSend,
    verifier_ciphertext:seal(r.keys,context(r,s.id,"verifier"),s.verifier)});
  return authorizationUrl({...r.config,send:requestSend},s.state,s.verifier,normalizedEmail(result.email));
}
export async function completeMailboxOAuth(r:PilotRuntime,state:string,code:string) {
  if(!validState(state)||!code||code.length>4096)throw new PilotError("protocol");
  const digest=stateHash(state), claim=await r.rpc("consume",{state_hash:digest,session_id:requireId(r.sessionId)});
  const id=requireId(claim.id), send=claim.send_scope===true;
  if(send&&!r.sendAllowed)throw new PilotError("configuration");
  const verifier=unseal(r.keys,context(r,id,"verifier"),cipher(claim.verifier_ciphertext));
  if(!validState(verifier))throw new PilotError("protocol");
  const config={...r.config,send}, signal=AbortSignal.timeout(20000);
  const tokens=await exchangeCode(config,code,verifier,r.fetcher,signal);
  const identity=await mailboxIdentity(config.provider,tokens.access,r.fetcher,signal);
  if(identity.email!==normalizedEmail(claim.email))throw new PilotError("identity");
  await r.rpc("connect",{state_hash:digest,session_id:requireId(r.sessionId),email:identity.email,token_ciphertext:seal(r.keys,context(r,id,"token"),tokens),
    cursor:identity.cursor,baseline_ready:identity.ready});
}

// Operations serialize via a durable DB lease. Before a refresh is attempted
// we set refresh_pending; a crash or failed refresh requires reauthorization,
// never a blind refresh using a potentially rotated token. Persist first.
async function withMailbox<T>(r:PilotRuntime,id:string,fn:(session:{provider:Provider;access:string;email:string;cursor:Cursor;ready:boolean;send:boolean;signal:AbortSignal;rpc:PilotRpc})=>Promise<T>):Promise<T> {
  requireId(id);
  const lease=randomUUID(), base={connection_id:id,lease_token:lease};
  const rpc:PilotRpc=(op,payload)=>r.rpc(op,{...payload,...base});
  const claim=await rpc("claim",{});
  if(claim.status!=="connected")throw new PilotError("reauthorize");
  let finalOperation="release";
  try {
    const send=claim.send_scope===true;
    if(send&&!r.sendAllowed)throw new PilotError("configuration");
    const config={...r.config,send};
    const signal=AbortSignal.timeout(60000); // shorter than the DB lease
    let tokens=checkedTokens(unseal(r.keys,context(r,id,"token"),cipher(claim.token_ciphertext)),config);
    if(tokens.expiresAt<=Date.now()+120000){
      await rpc("begin_refresh",{});
      // If any part fails, release sees refresh_pending and disables the token.
      tokens=await refreshTokens(config,tokens,r.fetcher,signal);
      await rpc("save_refresh",{token_ciphertext:seal(r.keys,context(r,id,"token"),tokens)});
    }
    const account=normalizedEmail(claim.email);
    const identity=await mailboxIdentity(config.provider,tokens.access,r.fetcher,signal);
    if(identity.email!==account){finalOperation="reauthorize";throw new PilotError("identity");}
    return await fn({provider:config.provider,access:tokens.access,email:account,cursor:claim.cursor as Cursor,ready:claim.baseline_ready===true,send,signal,rpc});
  } catch(e) {
    if(e instanceof PilotError && e.reason==="reauthorize")finalOperation="reauthorize";
    if(e instanceof PilotError && e.reason==="expired_cursor")finalOperation="resync_required";
    throw e;
  } finally {
    // Unknown release is harmless: expired leases are fenced and pending
    // refreshes fail closed. No send is retried based on release failure.
    await rpc(finalOperation,{}).catch(()=>{});
  }
}
export async function runMailboxSync(r:PilotRuntime,id:string) {
  return withMailbox(r,id,async s=>{
    const page=await syncPage(s.provider,s.access,s.email,s.cursor,r.fetcher,s.signal);
    const result=await s.rpc("commit_page",{cursor:page.cursor,baseline_ready:page.ready,events:page.events});
    return {inserted:result.inserted,baselineReady:page.ready};
  });
}
export async function runMailboxTestSend(r:PilotRuntime,id:string,requestId:string,preview:{email:string;subject:string;body:string}) {
  if(!r.sendAllowed||!isUuid(requestId)||preview.subject!==TEST_SUBJECT||preview.body!==TEST_BODY)throw new PilotError("configuration");
  return withMailbox(r,id,async s=>{
    if(!s.send||!s.ready||s.email!==preview.email)throw new PilotError("scope");
    // All outbound content is fixed and visible before the owner's click.
    // The durable uncertainty record commits before the network call.
    const gate=await s.rpc("reserve_send",{request_id:requestId,email:s.email,subject:TEST_SUBJECT,body:TEST_BODY});
    if(gate.submit!==true)return {state:gate.state,submitted:false};
    try {
      const receipt=await submitSelfTest(s.provider,s.access,s.email,requestId,r.fetcher,s.signal);
      await s.rpc("accept_send",{request_id:requestId,receipt});
      return {state:"provider_accepted",submitted:true};
    }catch{
      // Includes timeouts, HTTP errors and unknown database commit outcomes.
      // Sync can establish positive inbox observation; absence is not proof.
      return {state:"uncertain",submitted:true};
    }
  });
}
