import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";

export type Provider = "gmail" | "outlook";
export type Fetcher = typeof fetch;
export type OAuthConfig = { provider: Provider; clientId: string; clientSecret: string; redirectUri: string; send: boolean };
export type Tokens = { access: string; refresh: string; expiresAt: number; scopes: string[] };
export type Cursor = { kind: "gmail"; history: string; page?: string } | { kind: "outlook"; url: string | null; ready: boolean };
export type PilotEvent = { provider_message_id: string; request_id: string; received_at: string };
export const TEST_SUBJECT = "Nudgelark mailbox integration test";
export const TEST_BODY = "This is a controlled Nudgelark mailbox test. No outreach or response is requested.";
export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const emailPattern = /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
export function normalizedEmail(v: unknown): string {
  if (typeof v !== "string" || v.length > 254 || !emailPattern.test(v.toLowerCase())) throw new PilotError("identity");
  return v.toLowerCase();
}
export class PilotError extends Error {
  readonly reason: "configuration" | "identity" | "scope" | "protocol" | "unavailable" | "expired_cursor" | "reauthorize";
  readonly status?: number;
  constructor(reason: PilotError["reason"], status?: number) {
    super(`Mailbox pilot: ${reason}`); this.reason=reason; this.status=status;
  }
}
export const stateHash = (state: string) => createHash("sha256").update(state).digest("hex");
export const newOAuthState = () => ({ id: randomUUID(), state: randomBytes(32).toString("base64url"), verifier: randomBytes(32).toString("base64url") });
export const validState = (state: unknown): state is string => typeof state === "string" && /^[A-Za-z0-9_-]{43}$/.test(state);

// AES-256-GCM, unique random nonce and authenticated context. The operator
// supplies a versioned keyring; old keys decrypt only until rewrapped/rotated.
export type Keyring = { current: string; keys: Record<string, string> };
function keyBytes(ring: Keyring, id: string) {
  const key = ring.keys[id];
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(id) || !key || !/^[A-Za-z0-9_-]{43}$/.test(key) || Buffer.from(key, "base64url").length !== 32)
    throw new PilotError("configuration");
  return Buffer.from(key, "base64url");
}
export function seal(ring: Keyring, context: string, value: unknown): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", keyBytes(ring, ring.current), iv);
  cipher.setAAD(Buffer.from(context));
  const out = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", ring.current, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), out.toString("base64url")].join(".");
}
export function unseal(ring: Keyring, context: string, envelope: string): unknown {
  try {
    const parts = envelope.split(".");
    if (envelope.length > 32000 || parts.length !== 5 || parts[0] !== "v1" || !parts.slice(2).every(v => /^[A-Za-z0-9_-]+$/.test(v))) throw Error();
    const [, kid, iv, tag, ciphertext] = parts;
    const nonce = Buffer.from(iv, "base64url"), auth = Buffer.from(tag, "base64url");
    if (nonce.length !== 12 || auth.length !== 16) throw Error();
    const decipher = createDecipheriv("aes-256-gcm", keyBytes(ring, kid), nonce);
    decipher.setAAD(Buffer.from(context)); decipher.setAuthTag(auth);
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8"));
  } catch { throw new PilotError("configuration"); }
}
export function tokenContext(workspace: string, provider: Provider, id: string, purpose: "token" | "verifier") {
  if (!isUuid(workspace) || !isUuid(id)) throw new PilotError("configuration");
  return `nudgelark-mailbox:v1:${workspace}:${provider}:${id}:${purpose}`;
}
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const GRAPH = "https://graph.microsoft.com/v1.0/me";
const endpoints = {
  gmail: { authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token" },
  outlook: { authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", token: "https://login.microsoftonline.com/common/oauth2/v2.0/token" },
};
function scopeList(provider: Provider, send: boolean) {
  if (provider === "gmail") return ["https://www.googleapis.com/auth/gmail.metadata", ...(send ? ["https://www.googleapis.com/auth/gmail.send"] : [])];
  return ["offline_access", "User.Read", "Mail.ReadBasic", ...(send ? ["Mail.Send"] : [])];
}
function normalizeScope(provider: Provider, scope: string) {
  return provider === "outlook" ? scope.replace(/^https:\/\/graph\.microsoft\.com\//i, "").toLowerCase() : scope;
}
function verifyScopes(c: OAuthConfig, scopes: string[]) {
  const required = scopeList(c.provider, c.send).map(s => normalizeScope(c.provider, s)).filter(s => s !== "offline_access");
  const extra = c.provider === "outlook" ? ["offline_access", "openid", "profile", "email"] : [];
  const actual = scopes.map(s => normalizeScope(c.provider, s));
  if (actual.some(s => !required.includes(s) && !extra.includes(s)) || required.some(s => !actual.includes(s))) throw new PilotError("scope");
}
export function authorizationUrl(config: OAuthConfig, state: string, verifier: string, email: string) {
  if (!validState(state) || !validState(verifier)) throw new PilotError("configuration");
  const url = new URL(endpoints[config.provider].authorize);
  const query = new URLSearchParams({ client_id:config.clientId, redirect_uri:config.redirectUri, response_type:"code",
    scope:scopeList(config.provider,config.send).join(" "), state, code_challenge:createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method:"S256", login_hint:normalizedEmail(email), prompt:config.provider==="gmail"?"consent":"select_account" });
  if (config.provider === "gmail") query.set("access_type", "offline");
  else query.set("response_mode", "query");
  url.search = query.toString(); return url.toString();
}
// No redirects, retries, response logging or arbitrary endpoint override.
// Read a bounded response (including chunked responses) before parsing.
async function request(fetcher: Fetcher, url: string, init: RequestInit, signal: AbortSignal, limit=524288) {
  let response: Response;
  try { response = await fetcher(url, { ...init, redirect:"error", cache:"no-store", signal:AbortSignal.any([signal, AbortSignal.timeout(8000)]) }); }
  catch { throw new PilotError("unavailable"); }
  if (!response.ok) {
    // Do not retain provider errors or token-containing responses.
    await response.body?.cancel().catch(()=>{});
    throw new PilotError(response.status===401?"reauthorize":"unavailable", response.status);
  }
  if (response.status===202 || response.status===204) return { status:response.status, json:null };
  const reader = response.body?.getReader();
  if (!reader) throw new PilotError("protocol");
  const chunks: Uint8Array[] = []; let size=0;
  try {
    while (true) { const {done,value}=await reader.read(); if(done)break; size+=value.length;
      if(size>limit){await reader.cancel();throw new PilotError("protocol");} chunks.push(value); }
    return { status:response.status, json:JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown };
  } catch { throw new PilotError("protocol"); }
}
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v!=="object" || Array.isArray(v)) throw new PilotError("protocol");
  return v as Record<string,unknown>;
}
function string(v: unknown, max=512): string {
  if (typeof v!=="string" || !v || v.length>max || /[\u0000-\u001f\u007f]/.test(v)) throw new PilotError("protocol");
  return v;
}
function array(v: unknown, max: number): unknown[] {
  if (!Array.isArray(v) || v.length>max) throw new PilotError("protocol"); return v;
}
export function checkedTokens(value: unknown, config: OAuthConfig): Tokens {
  const v=object(value), access=string(v.access,12000), refresh=string(v.refresh,12000), expiresAt=v.expiresAt;
  if (typeof expiresAt!=="number" || !Number.isSafeInteger(expiresAt) || expiresAt<0) throw new PilotError("protocol");
  const scopes=array(v.scopes,12).map(s=>string(s,200)); verifyScopes(config, scopes);
  return {access,refresh,expiresAt,scopes};
}
async function tokenRequest(config: OAuthConfig, params: Record<string,string>, previous: Tokens | null, fetcher: Fetcher, signal: AbortSignal) {
  const body=new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,...params});
  const res=await request(fetcher,endpoints[config.provider].token,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body},signal,64000);
  const v=object(res.json), expires=Number(v.expires_in);
  if (String(v.token_type).toLowerCase()!=="bearer" || !Number.isInteger(expires) || expires<60 || expires>86400) throw new PilotError("protocol");
  const scopes=typeof v.scope==="string"?v.scope.split(/\s+/).filter(Boolean):previous?.scopes;
  return checkedTokens({access:v.access_token,refresh:v.refresh_token??previous?.refresh,expiresAt:Date.now()+expires*1000,scopes},config);
}
export function exchangeCode(config: OAuthConfig, code: string, verifier: string, fetcher: Fetcher, signal: AbortSignal) {
  if (!validState(verifier)) throw new PilotError("configuration");
  return tokenRequest(config,{grant_type:"authorization_code",code:string(code,4096),code_verifier:verifier,redirect_uri:config.redirectUri},null,fetcher,signal);
}
export function refreshTokens(config: OAuthConfig, previous: Tokens, fetcher: Fetcher, signal: AbortSignal) {
  const params: Record<string,string>={grant_type:"refresh_token",refresh_token:previous.refresh};
  if(config.provider==="outlook")params.scope=scopeList(config.provider,config.send).join(" ");
  return tokenRequest(config,params,previous,fetcher,signal);
}
function headers(provider: Provider, token: string, more: Record<string,string>={}) {
  return { Authorization:`Bearer ${token}`, Accept:"application/json", ...(provider==="outlook"?{Prefer:'IdType="ImmutableId", odata.maxpagesize=10'}:{}), ...more };
}
async function get(provider: Provider, token: string, url: string, fetcher: Fetcher, signal: AbortSignal) {
  return object((await request(fetcher,url,{method:"GET",headers:headers(provider,token)},signal)).json);
}
function historyId(v: unknown) { const h=string(v,40); if(!/^\d+$/.test(h))throw new PilotError("protocol");return h; }
export async function mailboxIdentity(provider: Provider, token: string, fetcher: Fetcher, signal: AbortSignal): Promise<{email:string; cursor:Cursor; ready:boolean}> {
  if (provider==="gmail") {
    const p=await get(provider,token,`${GMAIL}/profile`,fetcher,signal);
    return {email:normalizedEmail(p.emailAddress),cursor:{kind:"gmail",history:historyId(p.historyId)},ready:true};
  }
  const p=await get(provider,token,`${GRAPH}?$select=mail`,fetcher,signal);
  // Do not assume a sign-in UPN is the SMTP address.
  return {email:normalizedEmail(p.mail),cursor:{kind:"outlook",url:null,ready:false},ready:false};
}
function headerMap(input: unknown) {
  const result=new Map<string,string>(); const duplicate=new Set<string>();
  for (const raw of array(input,100)) { const h=object(raw); const name=string(h.name,100).toLowerCase();
    if (!['from','to','subject','x-nudgelark-test-id'].includes(name))continue;
    if(result.has(name))duplicate.add(name); else result.set(name,string(h.value,1000)); }
  for(const key of duplicate)result.delete(key);
  return result;
}
function headerEmail(value: string|undefined) {
  if(!value)return null;
  // Single exact address or ordinary display-name <address>; no groups/lists.
  const match=value.match(/^(?:[^<>,;]+\s)?<([^<>,;]+)>$/); const address=(match?.[1]??value).trim().toLowerCase();
  return emailPattern.test(address)?address:null;
}
function event(id: unknown, marker: unknown, date: unknown): PilotEvent | null {
  if (!isUuid(marker) || typeof date!=="string" || !Number.isFinite(Date.parse(date)))return null;
  return {provider_message_id:string(id),request_id:marker,received_at:new Date(date).toISOString()};
}
function graphDeltaUrl(value: unknown): string {
  const url=new URL(string(value,11000));
  // Restrict opaque links to the delegated user's folder delta endpoint. No
  // redirect, foreign host, arbitrary Graph operation, dot path or credentials.
  if (url.origin!=="https://graph.microsoft.com" || url.username || url.password || url.hash ||
      !/^\/v1\.0\/me\/mailFolders(?:\/[A-Za-z0-9_%=+.-]+|\('[A-Za-z0-9_%=+.-]+'\))\/messages\/delta$/i.test(url.pathname) ||
      /%2e|%2f|%5c/i.test(url.pathname)) throw new PilotError("protocol");
  return url.toString();
}
const deltaStart=`${GRAPH}/mailFolders/inbox/messages/delta?$select=id,subject,from,toRecipients,receivedDateTime`;
export async function syncPage(provider: Provider, token: string, email: string, cursor: Cursor, fetcher: Fetcher, signal: AbortSignal): Promise<{cursor:Cursor;ready:boolean;events:PilotEvent[]}> {
  if(cursor.kind!==provider)throw new PilotError("protocol");
  const account=normalizedEmail(email);
  try {
    if(cursor.kind==="gmail") {
      const query=new URLSearchParams({startHistoryId:historyId(cursor.history),historyTypes:"messageAdded",labelId:"INBOX",maxResults:"10"});
      if(cursor.page)query.set("pageToken",string(cursor.page,2000));
      const h=await get(provider,token,`${GMAIL}/history?${query}`,fetcher,signal);
      const ids=new Set<string>();
      for(const rec of array(h.history??[],50))for(const item of array(object(rec).messagesAdded??[],50))ids.add(string(object(object(item).message).id));
      if(ids.size>50)throw new PilotError("protocol");
      const events: PilotEvent[]=[];
      // Bound parallel I/O; any failed fetch (except vanished message) stops
      // the page without advancing the history cursor.
      const batch=[...ids];
      for(let i=0;i<batch.length;i+=10) await Promise.all(batch.slice(i,i+10).map(async id=>{
        const q=new URLSearchParams({format:"metadata"});for(const k of ['From','To','Subject','X-Nudgelark-Test-Id'])q.append('metadataHeaders',k);
        let m:Record<string,unknown>;
        try {m=await get(provider,token,`${GMAIL}/messages/${encodeURIComponent(id)}?${q}`,fetcher,signal);}catch(e){if(e instanceof PilotError&&e.status===404)return;throw e;}
        if(m.id!==id||!array(m.labelIds??[],100).includes("INBOX"))return;
        const map=headerMap(object(m.payload).headers);
        if(map.get('subject')!==TEST_SUBJECT||headerEmail(map.get('from'))!==account||headerEmail(map.get('to'))!==account)return;
        const ms=Number(m.internalDate);if(!Number.isSafeInteger(ms)||ms<0||ms>8640000000000000)return;
        const e=event(id,map.get('x-nudgelark-test-id'),new Date(ms).toISOString());if(e)events.push(e);
      }));
      const next:Cursor=h.nextPageToken?{kind:"gmail",history:cursor.history,page:string(h.nextPageToken,2000)}:{kind:"gmail",history:historyId(h.historyId)};
      return {cursor:next,ready:true,events};
    }
    const h=await get(provider,token,cursor.url===null?deltaStart:graphDeltaUrl(cursor.url),fetcher,signal);
    const next=h['@odata.nextLink'],delta=h['@odata.deltaLink'];if(Boolean(next)===Boolean(delta))throw new PilotError("protocol");
    const nextUrl=graphDeltaUrl(next??delta), events:PilotEvent[]=[];
    const messages=array(h.value,50);
    for(let i=0;i<messages.length;i+=10) await Promise.all(messages.slice(i,i+10).map(async raw=>{
      const m=object(raw);if(m['@removed']||m.subject!==TEST_SUBJECT)return;
      const from=object(object(m.from).emailAddress).address, recipients=array(m.toRecipients,10);
      if(typeof from!=="string"||from.toLowerCase()!==account||recipients.length!==1)return;
      const to=object(object(recipients[0]).emailAddress).address;if(typeof to!=="string"||to.toLowerCase()!==account)return;
      const id=string(m.id);let details:Record<string,unknown>;
      try{details=await get(provider,token,`${GRAPH}/messages/${encodeURIComponent(id)}?$select=id,internetMessageHeaders`,fetcher,signal);}catch(e){if(e instanceof PilotError&&e.status===404)return;throw e;}
      if(details.id!==id)throw new PilotError("protocol");
      const map=headerMap(details.internetMessageHeaders);
      const e=event(id,map.get('x-nudgelark-test-id'),m.receivedDateTime);if(e)events.push(e);
    }));
    const ready=cursor.ready||Boolean(delta);
    return {cursor:{kind:"outlook",url:nextUrl,ready},ready,events};
  }catch(e){if(e instanceof PilotError&&((provider==="gmail"&&e.status===404)||(provider==="outlook"&&[404,410].includes(e.status??0))))throw new PilotError("expired_cursor",e.status);throw e;}
}
export async function submitSelfTest(provider: Provider, token: string, address: string, requestId: string, fetcher: Fetcher, signal: AbortSignal): Promise<string|null> {
  const email=normalizedEmail(address);if(!isUuid(requestId))throw new PilotError("protocol");
  const init:RequestInit={method:"POST",headers:headers(provider,token,{"Content-Type":"application/json"})};
  if(provider==="gmail"){
    // Both sender and recipient are the verified same mailbox, no arbitrary
    // recipient, CC/BCC, attachments or user-supplied message body.
    const raw=[`From: ${email}`,`To: ${email}`,`Subject: ${TEST_SUBJECT}`,`X-Nudgelark-Test-Id: ${requestId}`,"MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","",TEST_BODY].join("\r\n");
    const r=await request(fetcher,`${GMAIL}/messages/send`,{...init,body:JSON.stringify({raw:Buffer.from(raw).toString("base64url")})},signal);
    if(r.status!==200)throw new PilotError("protocol");return string(object(r.json).id);
  }
  const r=await request(fetcher,`${GRAPH}/sendMail`,{...init,body:JSON.stringify({message:{subject:TEST_SUBJECT,body:{contentType:"Text",content:TEST_BODY},toRecipients:[{emailAddress:{address:email}}],internetMessageHeaders:[{name:"x-nudgelark-test-id",value:requestId}]},saveToSentItems:true})},signal);
  if(r.status!==202)throw new PilotError("protocol");return null; // accepted, not delivered
}
