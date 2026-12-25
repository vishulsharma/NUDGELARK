import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { PGlite } from '@electric-sql/pglite';
// Next's bundler resolves extensionless TypeScript imports. Node's native
// test runner uses exact specifiers; resolve this one known local module.
registerHooks({resolve(specifier,context,next){return next(specifier==='./mailbox-provider-core'&&context.parentURL?.endsWith('/server/mailbox-pilot-core.ts')?`${specifier}.ts`:specifier,context);}});
const {beginMailboxOAuth,completeMailboxOAuth,runMailboxSync,runMailboxTestSend}=await import('../server/mailbox-pilot-core.ts');
const {seal,unseal,stateHash,tokenContext,TEST_SUBJECT,TEST_BODY,syncPage,authorizationUrl,newOAuthState,exchangeCode,submitSelfTest}=await import('../server/mailbox-provider-core.ts');
const {openAIRecipeAdapter}=await import('../server/inbox-openai-core.ts');
const {suggestInboxResponse}=await import('../server/inbox-response-core.ts');
const {hasRecentAuthentication}=await import('../server/fresh-auth.ts');
const [owner,other,editor]=[1,2,3].map(n=>`76000000-0000-4000-8000-00000000000${n}`);
const keys={current:'test-v1',keys:{'test-v1':randomBytes(32).toString('base64url')}};
const capability=randomBytes(32).toString('base64url');
const email='pilot@example.test';
const preview={email,subject:TEST_SUBJECT,body:TEST_BODY};
const gmailScopes='https://www.googleapis.com/auth/gmail.metadata https://www.googleapis.com/auth/gmail.send';
const graphScopes='Mail.ReadBasic Mail.Send User.Read';
const response=(data,status=200)=>Response.json(data,{status});
const tokenResponse=(provider,refresh='refresh-initial',expires=60)=>response({token_type:'Bearer',access_token:'test-access',refresh_token:refresh,expires_in:expires,scope:provider==='gmail'?gmailScopes:graphScopes});
const config=provider=>({provider,clientId:'test-client',clientSecret:'test-secret',redirectUri:`https://local.example.test/product/mailboxes/callback/${provider}`});

function fakeGmail(){
  const calls=[];let sends=0,refreshes=0,historyPage=0,marker=null,failRefresh=false,expireCursor=false,wrongIdentity=false,failPage=false,received=Date.now();
  const fetcher=async(url,init)=>{calls.push({url:String(url),method:init.method});assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
    const u=new URL(url);
    if(u.hostname==='oauth2.googleapis.com'){
      const p=new URLSearchParams(init.body);assert.equal(p.get('client_secret'),'test-secret');
      if(p.get('grant_type')==='refresh_token'){refreshes++;assert.ok(p.get('refresh_token').startsWith('refresh-'));if(failRefresh)return response({error:'invalid_grant'},400);return tokenResponse('gmail','refresh-rotated',3600);}
      assert.equal(p.get('grant_type'),'authorization_code');assert.match(p.get('code_verifier'),/^[A-Za-z0-9_-]{43}$/);assert.equal(p.get('redirect_uri'),config('gmail').redirectUri);return tokenResponse('gmail');
    }
    assert.equal(u.origin,'https://gmail.googleapis.com');assert.equal(init.headers.Authorization,'Bearer test-access');
    if(u.pathname.endsWith('/profile'))return response({emailAddress:wrongIdentity?'wrong@example.test':email,historyId:'100'});
    if(u.pathname.endsWith('/messages/send')){
      sends++;const raw=Buffer.from(JSON.parse(init.body).raw,'base64url').toString();assert.ok(raw.includes(`From: ${email}\r\nTo: ${email}`));assert.ok(raw.endsWith(TEST_BODY));assert.ok(!/\r\n(?:Cc|Bcc):/i.test(raw));marker=raw.match(/X-Nudgelark-Test-Id: ([\w-]+)/)[1];received=Date.now();return response({id:'sent-gmail'});
    }
    if(u.pathname.endsWith('/history')){
      if(expireCursor)return response({},404);
      if(failPage)return response({},429);
      assert.equal(u.searchParams.get('labelId'),'INBOX');assert.equal(u.searchParams.get('historyTypes'),'messageAdded');
      historyPage++;
      if(historyPage===1){assert.equal(u.searchParams.get('startHistoryId'),'100');return response({history:[{messagesAdded:[{message:{id:'inbox-gmail'}},{message:{id:'inbox-gmail'}},{message:{id:'unrelated-gmail'}}]}],historyId:'101',nextPageToken:'page-two'});}
      if(historyPage===2){assert.equal(u.searchParams.get('startHistoryId'),'100');assert.equal(u.searchParams.get('pageToken'),'page-two');return response({history:[{messagesAdded:[{message:{id:'inbox-gmail'}}]}],historyId:'102'});}
      assert.equal(u.searchParams.get('startHistoryId'),'102');return response({historyId:'103'});
    }
    if(u.pathname.endsWith('/messages/inbox-gmail')){
      assert.equal(u.searchParams.get('format'),'metadata');return response({id:'inbox-gmail',labelIds:['INBOX'],internalDate:String(received),payload:{headers:[{name:'From',value:email},{name:'To',value:email},{name:'Subject',value:TEST_SUBJECT},{name:'X-Nudgelark-Test-Id',value:marker}]}});
    }
    if(u.pathname.endsWith('/messages/unrelated-gmail'))return response({id:'unrelated-gmail',labelIds:['INBOX'],payload:{headers:[{name:'Subject',value:'Unrelated private message'}]}});
    throw Error('Unexpected URL');
  };
  return {fetcher,calls,get sends(){return sends;},get refreshes(){return refreshes;},set failRefresh(v){failRefresh=v;},set expireCursor(v){expireCursor=v;},set wrongIdentity(v){wrongIdentity=v;},set failPage(v){failPage=v;}};
}
function fakeOutlook(){
  let calls=0,sends=0,marker=null,failSend=true,received=new Date().toISOString();
  const delta='https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta';
  const fetcher=async(url,init)=>{const u=new URL(url);assert.equal(init.redirect,'error');
    if(u.hostname==='login.microsoftonline.com')return tokenResponse('outlook','refresh-outlook',3600);
    assert.equal(u.origin,'https://graph.microsoft.com');assert.match(init.headers.Prefer,/ImmutableId/);
    if(u.pathname==='/v1.0/me')return response({mail:email});
    if(u.pathname.endsWith('/sendMail')){sends++;const b=JSON.parse(init.body);assert.deepEqual(b.message.toRecipients,[{emailAddress:{address:email}}]);assert.equal(b.message.subject,TEST_SUBJECT);assert.equal(b.message.body.content,TEST_BODY);marker=b.message.internetMessageHeaders[0].value;received=new Date().toISOString();if(failSend)throw Error('ambiguous network loss');return new Response(null,{status:202});}
    if(u.pathname.endsWith('/delta')){calls++;
      if(calls===1)return response({value:[], '@odata.nextLink':`${delta}?$skiptoken=abc`});
      if(calls===2){assert.equal(u.searchParams.get('$skiptoken'),'abc');return response({value:[], '@odata.deltaLink':`${delta}?$deltatoken=def`});}
      assert.equal(u.searchParams.get('$deltatoken'),'def');return response({value:[{id:'outlook-immutable',subject:TEST_SUBJECT,from:{emailAddress:{address:email}},toRecipients:[{emailAddress:{address:email}}],receivedDateTime:received},{id:'removed','@removed':{reason:'deleted'}}], '@odata.deltaLink':`${delta}?$deltatoken=def`});
    }
    if(u.pathname.endsWith('/messages/outlook-immutable'))return response({id:'outlook-immutable',internetMessageHeaders:[{name:'x-nudgelark-test-id',value:marker}]});
    throw Error('Unexpected URL');
  };
  return {fetcher,get sends(){return sends;},set failSend(v){failSend=v;}};
}

test('mailbox pilot private owner/capability gate, exact OAuth state, durable refresh, cursor commits and duplicate-safe self-test',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role authenticated nologin; create role anon nologin; create schema auth;
      create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const root=new URL('../supabase/migrations/',import.meta.url);
    for(const f of (await readdir(root)).filter(x=>x.endsWith('.sql')).sort())await db.exec(await readFile(new URL(f,root),'utf8'));
    await db.query('insert into auth.users values ($1),($2),($3)',[owner,other,editor]);
    const as=(actor,sql,args=[])=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);return (await tx.query(sql,args)).rows;});
    const n=(await as(owner,"select public.create_agency_workspace('North') as id"))[0].id,w=(await as(other,"select public.create_agency_workspace('West') as id"))[0].id;
    await db.query("insert into public.agency_memberships(workspace_id,user_id,role,active) values($1,$2,'editor',true)",[n,editor]);
    await db.query("insert into nudge_private.mailbox_pilot_config(workspace_id,provider,mailbox_email,capability_sha256,enabled,send_enabled) values($1,'gmail',$2,$3,true,true),($1,'outlook',$2,$3,true,true),($4,'gmail','west@example.test',$5,true,false)",[n,email,stateHash(capability),w,stateHash(randomBytes(32).toString('base64url'))]);
    const rpc=(provider,actor=owner,workspace=n,cap=capability)=>(op,payload)=>as(actor,'select public.mailbox_pilot($1,$2,$3,$4,$5::jsonb) as data',[workspace,provider,cap,op,JSON.stringify(payload)]).then(r=>r[0].data);
    const gmail=fakeGmail(),outlook=fakeOutlook();
    const sessionId=randomUUID();
    const runtime=(provider,fetcher,actor=owner,workspace=n,cap=capability)=>({workspace,sessionId,config:config(provider),keys,sendAllowed:true,rpc:rpc(provider,actor,workspace,cap),fetcher});
    const g=runtime('gmail',gmail.fetcher),o=runtime('outlook',outlook.fetcher);
    await assert.rejects(rpc('gmail',editor)('status',{}));await assert.rejects(rpc('gmail',other)('status',{}));await assert.rejects(rpc('gmail',owner,n,'x'.repeat(43))('status',{}));
    await assert.rejects(rpc('gmail',other,w)('status',{}));await assert.rejects(as(owner,'select * from nudge_private.mailbox_pilot_connections'));
    const url=new URL(await beginMailboxOAuth(g,true));const state=url.searchParams.get('state');
    assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('access_type'),'offline');
    await assert.rejects(completeMailboxOAuth(g,'x'.repeat(43),'code'));assert.equal(gmail.calls.length,0);
    await assert.rejects(completeMailboxOAuth(o,state,'code'));await assert.rejects(completeMailboxOAuth({...g,sessionId:randomUUID()},state,'code'));
    await assert.rejects(completeMailboxOAuth(runtime('gmail',gmail.fetcher,editor),state,'code'));
    const row=(await db.query('select * from nudge_private.mailbox_pilot_states where workspace_id=$1',[n])).rows[0];
    assert.notEqual(row.state_hash,state);assert.ok(!row.verifier_ciphertext.includes(state));
    await completeMailboxOAuth(g,state,'fixture-code');await assert.rejects(completeMailboxOAuth(g,state,'fixture-code'));
    const status=await g.rpc('status',{}),gid=status.connection_id;assert.equal(status.baseline_ready,true);assert.equal(status.status,'connected');
    const stored=(await db.query('select token_ciphertext from nudge_private.mailbox_pilot_connections where id=$1',[gid])).rows[0].token_ciphertext;
    assert.ok(!stored.includes('refresh-initial')&&!stored.includes('test-access'));assert.equal(unseal(keys,tokenContext(n,'gmail',gid,'token'),stored).refresh,'refresh-initial');
    assert.throws(()=>unseal(keys,tokenContext(w,'gmail',gid,'token'),stored));assert.throws(()=>unseal(keys,tokenContext(n,'outlook',gid,'token'),stored));
    const request=randomUUID();assert.deepEqual(await runMailboxTestSend(g,gid,request,preview),{state:'provider_accepted',submitted:true});
    assert.equal(gmail.sends,1);assert.equal(gmail.refreshes,1);
    const rotated=(await db.query('select token_ciphertext from nudge_private.mailbox_pilot_connections where id=$1',[gid])).rows[0].token_ciphertext;
    assert.equal(unseal(keys,tokenContext(n,'gmail',gid,'token'),rotated).refresh,'refresh-rotated');
    const replay=await runMailboxTestSend(g,gid,request,preview);assert.equal(replay.submitted,false);assert.equal(gmail.sends,1);
    await assert.rejects(runMailboxTestSend(g,gid,randomUUID(),preview));assert.equal(gmail.sends,1);
    await assert.rejects(runMailboxTestSend(g,gid,randomUUID(),{...preview,email:'not-self@example.test'}));
    gmail.failPage=true;await assert.rejects(runMailboxSync(g,gid));
    assert.equal((await db.query('select cursor from nudge_private.mailbox_pilot_connections where id=$1',[gid])).rows[0].cursor.history,'100');gmail.failPage=false;
    assert.equal((await runMailboxSync(g,gid)).inserted,1);assert.equal((await runMailboxSync(g,gid)).inserted,0);
    assert.equal((await g.rpc('status',{})).sends[0].state,'inbox_observed');assert.equal((await runMailboxSync(g,gid)).inserted,0);
    const only=(await db.query('select count(*)::int n from nudge_private.mailbox_pilot_events')).rows[0];assert.equal(only.n,1);
    // Mailbox cursor expiration is explicit; it cannot silently skip history.
    gmail.expireCursor=true;await assert.rejects(runMailboxSync(g,gid),/expired_cursor/);assert.equal((await g.rpc('status',{})).status,'resync_required');
    await assert.rejects(runMailboxTestSend(g,gid,randomUUID(),preview));
    // Graph baseline is multi-page. Unknown submit remains uncertain until
    // positively observed, never retried from absence or the same request ID.
    const ou=new URL(await beginMailboxOAuth(o,true));assert.equal(ou.origin,'https://login.microsoftonline.com');assert.match(ou.searchParams.get('scope'),/Mail.ReadBasic/);
    await completeMailboxOAuth(o,ou.searchParams.get('state'),'outlook-code');const oid=(await o.rpc('status',{})).connection_id;
    await assert.rejects(runMailboxTestSend(o,oid,randomUUID(),preview));assert.equal(outlook.sends,0);
    assert.equal((await runMailboxSync(o,oid)).baselineReady,false);assert.equal((await runMailboxSync(o,oid)).baselineReady,true);
    await as(owner,"select public.configure_offline_mail_schedule($1,'UTC','00:00','24:00',100,true)",[n]);
    await assert.rejects(runMailboxTestSend(o,oid,randomUUID(),preview),/suppression or pause/);assert.equal(outlook.sends,0);
    await as(owner,"select public.configure_offline_mail_schedule($1,'UTC','00:00','24:00',100,false)",[n]);
    const ore= randomUUID();assert.equal((await runMailboxTestSend(o,oid,ore,preview)).state,'uncertain');assert.equal(outlook.sends,1);
    assert.equal((await runMailboxTestSend(o,oid,ore,preview)).submitted,false);await assert.rejects(runMailboxTestSend(o,oid,randomUUID(),preview));assert.equal(outlook.sends,1);
    assert.equal((await runMailboxSync(o,oid)).inserted,1);assert.equal((await o.rpc('status',{})).sends[0].state,'inbox_observed');assert.equal((await runMailboxSync(o,oid)).inserted,0);
    assert.equal((await db.query('select count(*)::int n from public.agency_mail_delivery_jobs')).rows[0].n,0); // never converts to campaign send
    // Reject stale leases and fence refresh crashes; new owner epoch cannot
    // revive old consent. Reconnect can explicitly establish a new baseline.
    const held=randomUUID();await o.rpc('claim',{connection_id:oid,lease_token:held});await assert.rejects(o.rpc('claim',{connection_id:oid,lease_token:randomUUID()}));
    await assert.rejects(o.rpc('commit_page',{connection_id:oid,lease_token:randomUUID(),cursor:{kind:'outlook'},baseline_ready:true,events:[]}));
    await o.rpc('begin_refresh',{connection_id:oid,lease_token:held});await db.query("update nudge_private.mailbox_pilot_connections set lease_expires_at=now()-interval '1 second' where id=$1",[oid]);
    assert.equal((await o.rpc('claim',{connection_id:oid,lease_token:randomUUID()})).status,'reconnect_required');
    await assert.rejects(o.rpc('save_refresh',{connection_id:oid,lease_token:held,token_ciphertext:stored}));
    const again=new URL(await beginMailboxOAuth(g,true));gmail.expireCursor=false;await completeMailboxOAuth(g,again.searchParams.get('state'),'code');const gid2=(await g.rpc('status',{})).connection_id;
    gmail.failRefresh=true;await assert.rejects(runMailboxSync(g,gid2));assert.equal((await g.rpc('status',{})).status,'reconnect_required');
    const wrong=new URL(await beginMailboxOAuth(g,true));gmail.wrongIdentity=true;await assert.rejects(completeMailboxOAuth(g,wrong.searchParams.get('state'),'code'),/identity/);gmail.wrongIdentity=false;
    const exp=new URL(await beginMailboxOAuth(g,true));await db.query("update nudge_private.mailbox_pilot_states set expires_at=now()-interval '1 second' where state_hash=$1",[stateHash(exp.searchParams.get('state'))]);await assert.rejects(completeMailboxOAuth(g,exp.searchParams.get('state'),'code'));
    const final=new URL(await beginMailboxOAuth(g,true));await completeMailboxOAuth(g,final.searchParams.get('state'),'code');const gid3=(await g.rpc('status',{})).connection_id;
    await db.query('update public.agency_memberships set active=false where user_id=$1',[owner]);await db.query('update public.agency_memberships set active=true where user_id=$1',[owner]);
    assert.equal((await g.rpc('status',{})).status,'reconnect_required');await assert.rejects(runMailboxSync(g,gid3));
    await g.rpc('disconnect',{connection_id:gid3});assert.equal((await db.query('select token_ciphertext from nudge_private.mailbox_pilot_connections where id=$1',[gid3])).rows[0].token_ciphertext,null);
    await db.query('delete from auth.users where id=$1',[owner]);
    assert.equal((await db.query('select count(*)::int n from nudge_private.mailbox_pilot_sends where workspace_id=$1',[n])).rows[0].n,2);
    assert.equal((await db.query('select count(*)::int n from nudge_private.mailbox_pilot_events where workspace_id=$1',[n])).rows[0].n,2);
    assert.equal((await db.query('select count(*)::int n from nudge_private.mailbox_pilot_connections where workspace_id=$1 and token_ciphertext is not null',[n])).rows[0].n,0);
  }finally{await db.close();}
});

test('provider boundaries reject forged cursors, overbroad OAuth scopes and tampered envelopes',async()=>{
  assert.equal(hasRecentAuthentication({sub:owner,amr:[{method:'otp',timestamp:999}]},owner,1000),true);
  for(const amr of [[{method:'token_refresh',timestamp:999}],[{method:'otp',timestamp:99}],['otp'],[{method:'otp',timestamp:1061}]])assert.equal(hasRecentAuthentication({sub:owner,amr},owner,1000),false);
  assert.equal(hasRecentAuthentication({sub:other,amr:[{method:'otp',timestamp:999}]},owner,1000),false);
  const id=randomUUID(),context=tokenContext(owner,'gmail',id,'token'),box=seal(keys,context,{value:'fixture'});
  assert.deepEqual(unseal(keys,context,box),{value:'fixture'});assert.throws(()=>unseal(keys,context,box.replace(/\.[^.]+$/,'.AAAA')));
  const rotation={current:'next',keys:{...keys.keys,next:randomBytes(32).toString('base64url')}};assert.deepEqual(unseal(rotation,context,box),{value:'fixture'});
  const state=newOAuthState();assert.match(authorizationUrl({...config('gmail'),send:false},state.state,state.verifier,email),/code_challenge_method=S256/);
  await assert.rejects(exchangeCode({...config('gmail'),send:false},'code',state.verifier,async()=>tokenResponse('gmail'),AbortSignal.timeout(1000)),/scope/);
  let calls=0;
  await assert.rejects(syncPage('outlook','token',email,{kind:'outlook',url:'https://evil.example.test/v1.0/me/mailFolders/inbox/messages/delta',ready:true},async()=>{calls++;return response({});},AbortSignal.timeout(1000)),/protocol/);assert.equal(calls,0);
  await assert.rejects(syncPage('outlook','token',email,{kind:'outlook',url:null,ready:false},async()=>{calls++;return response({value:[], '@odata.nextLink':'https://evil.example.test/steal'});},AbortSignal.timeout(1000)),/protocol/);assert.equal(calls,1);
  const graph=fakeOutlook();graph.failSend=false;assert.equal(await submitSelfTest('outlook','token',email,randomUUID(),graph.fetcher,AbortSignal.timeout(1000)),null);assert.equal(graph.sends,1);
});

test('approved model adapter is opt-in, budget-before-network, enum-only and fail-closed',async()=>{
  const ctx={workspace_id:owner,intent:'positive',mock:true};let calls=0,reserved=false;
  const fetcher=async(url,init)=>{calls++;assert.ok(reserved);assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(init.redirect,'error');
    const req=JSON.parse(init.body);assert.equal(req.store,false);assert.deepEqual(req.tools,[]);assert.equal(req.max_output_tokens,32);assert.ok(!init.body.includes(owner));assert.deepEqual(req.text.format.schema.properties.template_key.enum,['positive_next_step','positive_details']);
    return response({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'{"template_key":"positive_details"}'}]}]});};
  const adapter=openAIRecipeAdapter({apiKey:'fixture-key',model:'approved-fixture'},fetcher);
  assert.equal((await suggestInboxResponse(ctx,{enabled:true,adapter,maximumCostMicrousd:10,reserveBudget:async()=>false})).state,'budget_blocked');assert.equal(calls,0);
  assert.deepEqual(await suggestInboxResponse(ctx,{enabled:true,adapter,maximumCostMicrousd:10,reserveBudget:async()=>{reserved=true;return true;}}),{recipe:'positive_details',state:'model_selected'});assert.equal(calls,1);
  const refuse=openAIRecipeAdapter({apiKey:'fixture-key',model:'approved-fixture'},async()=>response({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'refusal',refusal:'no'}]}]}));
  assert.equal((await suggestInboxResponse(ctx,{enabled:true,adapter:refuse,maximumCostMicrousd:10,reserveBudget:async()=>true})).state,'unavailable');
});
