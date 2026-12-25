import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { runMockDeliveryCycle, runMockDeliveryLoop } from '../server/offline-mail-worker.mjs';

const [owner,other,editor,viewer] = [1,2,3,4].map(n=>`72000000-0000-4000-8000-00000000000${n}`);
const add = (t,seconds)=>new Date(new Date(t).getTime()+seconds*1000).toISOString();

test('durable mock delivery leases, retry quota, reconciliation, crash recovery and duplicate protection', async () => {
  const directory = await mkdtemp(join(tmpdir(),'nudgelark-mail-worker-'));
  let db;
  try {
    db = new PGlite(directory);
    await db.exec(`create role authenticated nologin; create role anon nologin; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const root=new URL('../supabase/migrations/',import.meta.url);
    for(const name of (await readdir(root)).filter(n=>n.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(name,root),'utf8'));
    await db.query('insert into auth.users values ($1),($2),($3),($4)',[owner,other,editor,viewer]);
    const query = (actor,sql,args=[],trusted=false)=>db.transaction(async tx=>{
      if(!trusted) await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
      return (await tx.query(sql,args)).rows;
    });
    const id=async(actor,sql,args=[]) => (await query(actor,sql,args))[0].id;
    const n=await id(owner,"select public.create_agency_workspace('North') as id");
    const w=await id(other,"select public.create_agency_workspace('West') as id");
    await db.query("insert into public.agency_memberships(workspace_id,user_id,role,active) values ($1,$2,'editor',true),($1,$3,'viewer',true)",[n,editor,viewer]);
    const config = (cap=100,paused=false,workspace=n,actor=owner,start='00:00',end='24:00')=>query(actor,
      'select public.configure_offline_mail_schedule($1,$2,$3,$4,$5,$6)',[workspace,'UTC',start,end,cap,paused]);
    await config(); await config(100,false,w,other);
    const exec = (sql,args,actor=owner)=>query(actor,sql,args,true);
    const start=(await db.query("select (((now() at time zone 'UTC')::date+1)+time '09:00') at time zone 'UTC' as t")).rows[0].t;
    let t=add(start,0);
    const move=seconds=>{t=add(t,seconds);return t;};
    const makeDraft = async (lead,actor=owner)=>{
      const version=await id(actor,"select public.create_lead_draft($1,'email','standard') as id",[lead]);
      await query(actor,"select public.review_lead_draft($1,'approved')",[version]);
      const [v]=await query(actor,'select * from public.agency_current_drafts where id=$1',[version]);
      return id(actor,'select public.approve_offline_sequence_draft($1,$2,$3,$4,$5) as id',
        [version,'owner@studio.example.test',v.recipient_email,v.subject,v.body]);
    };
    const queue=async(name,workspace=n,actor=owner,queuedBy=actor)=>{
      const email=`buyer@${name}.example.test`;
      const lead=await id(actor,`insert into public.agency_leads
        (workspace_id,company,domain,service,contact_email,source_kind,source_reference,license_ref,provider_record_id,permission_expires_at)
        values($1,$2,$3,'Design',$4,'licensed_provider_mock','Synthetic worker fixture','Mock licence',$2,now()+interval '7 days') returning id`,
        [workspace,name,`${name}.example.test`,email]);
      await query(actor,"update public.agency_leads set verification_status='valid' where id=$1",[lead]);
      await query(actor,"select public.set_imported_lead_review($1,'qualified')",[lead]);
      const approval=await makeDraft(lead,actor);
      const step=await id(queuedBy,'select public.schedule_offline_sequence_step($1,$2) as id',[approval,t]);
      assert.equal((await exec('select nudge_private.run_offline_sequence_at($1,$2) as n',[workspace,t],actor))[0].n,1);
      return {lead,email,step,approval};
    };
    const claim=async(workspace=n,actor=owner)=> (await exec(
      'select * from nudge_private.claim_mock_delivery($1,$2)',[workspace,t],actor))[0];
    const submit=async(c,fault='accept',workspace=n,actor=owner)=>(await exec(
      'select nudge_private.submit_mock_delivery($1,$2,$3,$4,$5) as outcome',[workspace,c.step_id,c.lease_token,fault,t],actor))[0].outcome;
    const finish=async(c,workspace=n,actor=owner)=>(await exec(
      'select nudge_private.finish_mock_delivery($1,$2,$3,$4) as state',[workspace,c.step_id,c.lease_token,t],actor))[0].state;
    const reconcile=async(available=true,workspace=n,actor=owner)=>(await exec(
      'select nudge_private.reconcile_mock_deliveries($1,$2,$3) as n',[workspace,available,t],actor))[0].n;
    const job=async(step,actor=owner)=>(await query(actor,'select * from public.agency_mail_delivery_jobs where step_id=$1',[step]))[0];
    const receipts=async(step)=>Number((await db.query('select count(*) from nudge_private.mock_mail_receipts where step_id=$1',[step])).rows[0].count);
    const attempts=async(step)=>(await query(owner,'select attempt_number,outcome,quota_day,resolution from public.agency_mail_delivery_attempts where step_id=$1 order by attempt_number',[step]));

    const first=await queue('success');
    assert.equal((await job(first.step)).state,'queued');
    await assert.rejects(query(owner,'select * from nudge_private.claim_mock_delivery($1,$2)',[n,t]));
    await assert.rejects(query(owner,'select * from nudge_private.mock_mail_receipts'));
    await assert.rejects(query(owner,"update public.agency_mail_delivery_jobs set state='mock_confirmed' where step_id=$1",[first.step]));
    assert.equal(await job(first.step,other),undefined);
    await assert.rejects(claim(n,other),/workspace unavailable/);
    await assert.rejects(claim(n,editor),/owner unavailable/);
    // Competing claim requests cannot both obtain the same job.
    const claims=(await Promise.all([claim(),claim()])).filter(Boolean);
    assert.equal(claims.length,1);
    const c1=claims[0];
    assert.equal(c1.step_id,first.step);
    assert.equal(await submit(c1),'accepted');
    assert.equal(await submit(c1,'timeout_absent'),'accepted'); // replay ignores new fault, no second side effect
    assert.equal(await receipts(first.step),1);
    assert.equal(await finish(c1),'mock_confirmed');
    await assert.rejects(finish(c1),/lease unavailable/);
    await assert.rejects(submit(c1),/lease unavailable/);
    assert.equal(await claim(),undefined);
    assert.equal((await attempts(first.step)).length,1);

    move(1);
    const transient=await queue('transient');
    const c2=await claim();
    assert.equal(await submit(c2,'transient'),'transient'); assert.equal(await finish(c2),'retry_wait');
    assert.equal(await receipts(transient.step),0);
    move(59); assert.equal(await claim(),undefined); move(1);
    const c3=await claim(); assert.equal(c3.attempt_number,2);
    await assert.rejects(submit(c2),/lease unavailable/);
    assert.equal(await submit(c3),'accepted'); assert.equal(await finish(c3),'mock_confirmed');
    assert.equal(await receipts(transient.step),1);

    move(1);
    const accepted=await queue('ambiguous-accepted');
    const c4=await claim();
    assert.equal(await submit(c4,'timeout_accepted'),'unknown'); assert.equal(await finish(c4),'uncertain');
    assert.equal(await receipts(accepted.step),1);
    move(60); assert.equal(await reconcile(false),0); assert.equal(await claim(),undefined);
    assert.equal((await job(accepted.step)).state,'uncertain');
    move(60); assert.equal(await reconcile(),1); assert.equal((await job(accepted.step)).state,'mock_confirmed');
    assert.equal(await reconcile(),0); assert.equal(await receipts(accepted.step),1);

    move(1);
    const absent=await queue('ambiguous-absent');
    const c5=await claim();
    assert.equal(await submit(c5,'timeout_absent'),'unknown'); assert.equal(await finish(c5),'uncertain');
    move(60); assert.equal(await reconcile(false),0); assert.equal(await claim(),undefined);
    move(60); assert.equal(await reconcile(),1); assert.equal((await job(absent.step)).state,'retry_wait');
    assert.equal(await claim(),undefined); move(60);
    const c6=await claim(); assert.equal(await submit(c6),'accepted'); assert.equal(await finish(c6),'mock_confirmed');
    assert.equal(await receipts(absent.step),1);

    move(1);
    const crashed=await queue('crash-after-receipt');
    const c7=await claim(); assert.equal(await submit(c7),'accepted');
    // Simulated process exit: persisted receipt and lease survive reopening.
    await db.close(); db=new PGlite(directory);
    assert.equal((await job(crashed.step)).state,'leased'); assert.equal(await receipts(crashed.step),1);
    move(61); await assert.rejects(submit(c7),/lease unavailable/); assert.equal(await reconcile(),1);
    assert.equal((await job(crashed.step)).state,'mock_confirmed'); assert.equal(await claim(),undefined);

    move(1);
    const before=await queue('crash-before-submit');
    const c8=await claim(); move(61); assert.equal(await reconcile(false),0);
    assert.equal((await job(before.step)).state,'uncertain'); await assert.rejects(submit(c8),/lease unavailable/);
    move(60); assert.equal(await reconcile(),1); assert.equal((await job(before.step)).state,'retry_wait');
    move(60); const c9=await claim(); assert.equal(await submit(c9),'accepted'); assert.equal(await finish(c9),'mock_confirmed');

    move(1);
    const permanent=await queue('permanent');
    const c10=await claim(); await submit(c10,'permanent'); assert.equal(await finish(c10),'failed');
    assert.equal((await job(permanent.step)).terminal_reason,'permanent_failure');
    assert.equal(await receipts(permanent.step),0);

    move(1);
    const exhausted=await queue('exhausted');
    for(let i=1;i<=3;i++){
      const c=await claim(); assert.equal(c.attempt_number,i); await submit(c,'transient');
      assert.equal(await finish(c),i===3?'failed':'retry_wait'); move(i===1?60:300);
    }
    assert.equal(await claim(),undefined);
    assert.equal((await job(exhausted.step)).terminal_reason,'attempts_exhausted');

    move(1);
    const reply=await queue('reply-before-submit');
    const pending=await claim();
    await query(owner,'select public.record_offline_mail_reply($1,$2,$3,now(),false)',[reply.lead,'reply-worker',reply.email]);
    assert.equal(await submit(pending),'cancelled'); assert.equal(await finish(pending),'cancelled');
    assert.equal(await receipts(reply.step),0);
    move(1);
    const optout=await queue('optout-after-accept');
    const c11=await claim(); await submit(c11,'timeout_accepted'); await finish(c11);
    await query(owner,'select public.record_offline_mail_reply($1,$2,$3,now(),true)',[optout.lead,'optout-worker',optout.email]);
    assert.ok((await job(optout.step)).cancel_requested_reason);
    move(60); assert.equal(await reconcile(),1); assert.equal((await job(optout.step)).state,'mock_confirmed');
    assert.equal(await receipts(optout.step),1);

    move(1);
    const optoutAbsent=await queue('optout-uncertain-absent');
    const oac=await claim(); await submit(oac,'timeout_absent'); await finish(oac);
    await query(owner,'select public.record_offline_mail_reply($1,$2,$3,now(),true)',[optoutAbsent.lead,'optout-absent-worker',optoutAbsent.email]);
    move(60); assert.equal(await reconcile(),1);
    assert.equal((await job(optoutAbsent.step)).state,'cancelled');
    assert.equal(await claim(),undefined);
    move(1);
    const suppressed=await queue('suppressed-before-claim');
    await query(owner,"insert into public.agency_mail_suppressions(workspace_id,recipient_email,reason) values ($1,$2,'manual')",[n,suppressed.email]);
    assert.equal((await job(suppressed.step)).state,'cancelled'); assert.equal(await claim(),undefined);
    const manual=await queue('cancel-manual');
    await query(editor,'select public.cancel_offline_sequence_step($1)',[manual.step]);
    assert.equal((await job(manual.step)).state,'cancelled');

    const stale=await queue('superseded-before-submit');
    const c12=await claim(); const newer=await makeDraft(stale.lead);
    await assert.rejects(id(owner,'select public.schedule_offline_sequence_step($1,$2) as id',[newer,add(t,86400)]),/Previous mock delivery/);
    assert.equal(await submit(c12),'cancelled'); assert.equal(await finish(c12),'cancelled');
    const staleActor=await queue('revoked-actor',n,owner,editor);
    await db.query('update public.agency_memberships set active=false where user_id=$1',[editor]);
    await db.query('update public.agency_memberships set active=true where user_id=$1',[editor]);
    assert.equal(await claim(),undefined); assert.equal((await job(staleActor.step)).state,'cancelled');

    const expired=await queue('source-expired-after-claim');
    const ec=await claim();
    await db.query('update public.agency_leads set permission_expires_at=now() where id=$1',[expired.lead]);
    assert.equal(await submit(ec),'cancelled'); assert.equal(await finish(ec),'cancelled');
    assert.equal(await receipts(expired.step),0);
    const revoked=await queue('reviewer-revoked-after-claim');
    const rc=await claim();
    await db.query('update public.agency_memberships set active=false where user_id=$1',[owner]);
    await db.query('update public.agency_memberships set active=true where user_id=$1',[owner]);
    assert.equal(await submit(rc),'cancelled'); assert.equal(await finish(rc),'cancelled');
    assert.equal(await receipts(revoked.step),0);

    // Actual submission quota is separate from scheduler admissions and
    // applies to retries; a different local day resets only that day.
    t=add(start,86400); await config(1);
    const quota=await queue('quota-retry');
    const c13=await claim(); await submit(c13,'transient'); await finish(c13);
    move(60); assert.equal(await claim(),undefined);
    t=add(start,86400*2);
    const c14=await claim(); assert.equal(await submit(c14),'accepted'); assert.equal(await finish(c14),'mock_confirmed');
    assert.equal((await attempts(quota.step)).filter(a=>a.quota_day).length,2);
    const west=await queue('success',w,other);
    const wc=await claim(w,other); assert.equal(wc.step_id,west.step);
    await submit(wc,'accept',w,other); await finish(wc,w,other);
    assert.equal((await job(west.step,other)).state,'mock_confirmed'); assert.equal(await job(west.step),undefined);

    // Pause/window changes between claim and submission never consume quota.
    t=add(start,86400*3); await config(100,false);
    const pa=await queue('paused-after-claim'); const pc=await claim();
    await config(100,true);
    assert.equal(await submit(pc),'deferred'); assert.equal(await finish(pc),'retry_wait');
    assert.equal((await attempts(pa.step))[0].quota_day,null);
    move(60); assert.equal(await claim(),undefined); await config(100,false);
    const result=await runMockDeliveryCycle({db,owner,workspace:n,testClock:()=>t,admit:false});
    assert.equal(result.mockConfirmed,1);
    assert.equal(await receipts(pa.step),1);
    const abort=new AbortController();
    let ticks=0;
    await runMockDeliveryLoop({db,owner,workspace:n,admit:false,testClock:()=>t,signal:abort.signal,
      intervalMs:1000,onCycle:()=>{ticks++;abort.abort();}});
    assert.equal(ticks,1);

    const duplicates=await db.query('select step_id,count(*) from nudge_private.mock_mail_receipts group by step_id having count(*)>1');
    assert.equal(duplicates.rows.length,0);
  } finally {
    if(db) await db.close();
    await rm(directory,{recursive:true,force:true});
  }
});
