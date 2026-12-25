import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { runMockDeliveryCycle } from '../server/offline-mail-worker.mjs';

const [owner,other,editor,viewer] = [1,2,3,4].map(n => `71000000-0000-4000-8000-00000000000${n}`);
const sender = 'owner@studio.example.test';
const shift = (date, hours) => new Date(new Date(date).getTime()+hours*3600000).toISOString();

test('current draft contract, scoped consent, timezone caps and repeatable mock sequence scheduling', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const root = new URL('../supabase/migrations/',import.meta.url);
    for (const name of (await readdir(root)).filter(n=>n.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(name,root),'utf8'));
    await db.query('insert into auth.users values ($1),($2),($3),($4)',[owner,other,editor,viewer]);
    const as = (actor,sql,args=[]) => db.transaction(async tx => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
      return (await tx.query(sql,args)).rows;
    });
    const one = async (...args) => (await as(...args))[0];
    const id = async (actor,sql,args=[]) => (await one(actor,sql,args)).id;
    const n = await id(owner,"select public.create_agency_workspace('North') as id");
    const w = await id(other,"select public.create_agency_workspace('West') as id");
    await db.query(`insert into public.agency_memberships(workspace_id,user_id,role,active)
      values ($1,$2,'editor',true),($1,$3,'viewer',true)`,[n,editor,viewer]);
    const makeLead = async (name,workspace=n,actor=owner,mock=true) => {
      const email = `buyer@${name}.example.test`;
      const lead = await id(actor,`insert into public.agency_leads
        (workspace_id,company,domain,service,contact_email,source_kind,source_reference,license_ref,provider_record_id,permission_expires_at)
        values ($1,$2,$3,'Web design',$4,$5,'Synthetic fixture',$6,$7,now()+interval '7 days') returning id`,
      [workspace,name,`${name}.example.test`,email,mock?'licensed_provider_mock':'agency_csv',mock?'Mock licence':null,mock?name:null]);
      if(mock) await as(actor,"update public.agency_leads set verification_status='valid' where id=$1",[lead]);
      await as(actor,"select public.set_imported_lead_review($1,'qualified')",[lead]);
      return {lead,email};
    };
    const draft = async (lead,actor=owner,channel='email',review=true) => {
      const version = await id(actor,"select public.create_lead_draft($1,$2,'standard') as id",[lead,channel]);
      if(review) await as(actor,"select public.review_lead_draft($1,'approved')",[version]);
      return one(actor,'select * from public.agency_current_drafts where id=$1',[version]);
    };
    const approve = (v,actor=owner,from=sender,body=v.body) => id(actor,
      'select public.approve_offline_sequence_draft($1,$2,$3,$4,$5) as id',[v.id,from,v.recipient_email,v.subject,body]);
    const schedule = (approval,at,actor=editor) => id(actor,
      'select public.schedule_offline_sequence_step($1,$2) as id',[approval,at]);
    const config = (paused,cap=1,zone='Asia/Kolkata',actor=owner,workspace=n) => as(actor,
      "select public.configure_offline_mail_schedule($1,$2,'09:00','17:00',$3,$4)",[workspace,zone,cap,paused]);
    const tick = async (at,workspace=n,actor=owner) => db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
      return (await tx.query('select nudge_private.run_offline_sequence_at($1,$2) as count',[workspace,at])).rows[0].count;
    });
    const status = (step) => one(owner,'select state,cancel_reason,step_number,simulated_local_day from public.agency_mail_sequence_steps where id=$1',[step]);

    const day = (await db.query(`select (((now() at time zone 'Asia/Kolkata')::date+1)+time '09:00')
      at time zone 'Asia/Kolkata' as t`)).rows[0].t;
    const morning = shift(day,0), early = shift(day,-1);
    const a = await makeLead('alpha');
    const b = await makeLead('bravo');
    const v = await draft(a.lead);
    assert.equal(v.review_scope,'content_only');
    assert.equal(v.review_is_current,true);
    const unreviewed = await draft(b.lead,owner,'email',false);
    await assert.rejects(approve(unreviewed),/Exact reviewed synthetic email/);
    await as(owner,"select public.review_lead_draft($1,'approved')",[unreviewed.id]);
    await assert.rejects(approve(v,editor),/owner unavailable/);
    await assert.rejects(approve(v,other),/draft unavailable/);
    await assert.rejects(approve(v,owner,sender,'Changed exact text'),/Exact reviewed synthetic email/);
    await assert.rejects(approve(v,owner,'real@outside.test'),/Exact reviewed synthetic email/);
    const real = await makeLead('csv',n,owner,false);
    await assert.rejects(approve(await draft(real.lead)),/Exact reviewed synthetic email/);
    await assert.rejects(approve(await draft(a.lead,owner,'linkedin')),/Exact reviewed synthetic email/);
    const ap = await approve(v);
    assert.equal(await approve(v),ap);
    await assert.rejects(approve(v,owner,'another@studio.example.test'),/fresh sequence approval/);
    assert.deepEqual(await as(other,'select * from public.agency_mail_sequence_approvals'),[]);
    await assert.rejects(schedule(ap,early),/Configure sequence schedule/);
    await assert.rejects(config(false,1,'Mars/Olympus'),/Invalid schedule/);
    await assert.rejects(config(false,101),/Invalid schedule/);
    await assert.rejects(config(false,1,'Asia/Kolkata',editor),/owner unavailable/);
    await assert.rejects(config(false,1,'Asia/Kolkata',other),/workspace unavailable/);
    await config(true);
    await assert.rejects(schedule(ap,early,other),/approval unavailable/);
    await assert.rejects(schedule(ap,early,viewer),/approval unavailable/);
    const first = await schedule(ap,early);
    assert.equal(await schedule(ap,early),first);
    await assert.rejects(schedule(ap,morning),/already exists/);
    const second = await schedule(await approve(unreviewed),shift(early,0.01));
    await assert.rejects(as(owner,"update public.agency_mail_sequence_steps set state='simulated' where id=$1",[first]));
    await assert.rejects(as(owner,"update public.agency_mail_sequence_approvals set body='edited' where id=$1",[ap]));
    await assert.rejects(as(owner,'select nudge_private.run_offline_sequence_at($1,$2)',[n,morning]));
    await assert.rejects(as(editor,'select public.run_offline_mail_scheduler($1)',[n]),/owner unavailable/);
    assert.equal((await one(owner,'select public.run_offline_mail_scheduler($1) as n',[n])).n,0);
    assert.equal(await tick(morning),0); // paused
    await config(false);
    assert.equal(await tick(shift(early,-1)),0); // not due
    assert.equal(await tick(shift(early,0.5)),0); // due but outside local window
    assert.equal(await tick(morning),1);
    assert.equal((await status(first)).state,'simulated');
    assert.equal((await runMockDeliveryCycle({db,owner,workspace:n,admit:false,testClock:()=>morning})).mockConfirmed,1);
    assert.equal((await status(second)).state,'scheduled');
    assert.equal(await tick(shift(morning,1)),0); // quota and retry
    await assert.rejects(config(false,1,'UTC'),/Time zone locked/);
    assert.equal(await tick(shift(morning,24)),1);
    assert.equal((await status(second)).state,'simulated');
    assert.equal((await runMockDeliveryCycle({db,owner,workspace:n,admit:false,testClock:()=>shift(morning,24)})).mockConfirmed,1);
    assert.notEqual(String((await status(first)).simulated_local_day),String((await status(second)).simulated_local_day));

    // A subsequent position needs a newly reviewed version and 24-hour delay.
    const v2 = await draft(a.lead);
    await assert.rejects(approve(v),/draft unavailable/);
    const ap2 = await approve(v2);
    await assert.rejects(schedule(ap2,shift(morning,23)),/follow-up delay/);
    const follow = await schedule(ap2,shift(morning,24));
    assert.equal((await status(follow)).step_number,2);
    await config(false,2);
    assert.equal(await tick(shift(morning,24)),1);
    assert.equal((await status(follow)).state,'simulated');

    // Newer versions and independent permission changes cancel stale work.
    const c = await makeLead('charlie');
    const ca = await approve(await draft(c.lead));
    const cj = await schedule(ca,shift(morning,48));
    const ca2 = await approve(await draft(c.lead));
    const cj2 = await schedule(ca2,shift(morning,48));
    assert.equal((await status(cj)).cancel_reason,'stale');
    assert.equal((await status(cj2)).step_number,1);
    await as(editor,"update public.agency_leads set verification_status='risky' where id=$1",[c.lead]);
    assert.equal(await tick(shift(morning,48)),0);
    assert.equal((await status(cj2)).cancel_reason,'stale');

    const d = await makeLead('delta');
    const dj = await schedule(await approve(await draft(d.lead)),shift(morning,48));
    await as(editor,'select public.record_offline_mail_reply($1,$2,$3,now(),false)',[d.lead,'reply-delta',d.email]);
    assert.equal((await status(dj)).cancel_reason,'reply');
    const e = await makeLead('echo');
    const ej = await schedule(await approve(await draft(e.lead)),shift(morning,48));
    await as(editor,`insert into public.agency_mail_suppressions(workspace_id,recipient_email,reason)
      values ($1,$2,'unsubscribe')`,[n,e.email]);
    assert.equal((await status(ej)).cancel_reason,'suppression');
    const f = await makeLead('foxtrot');
    const fj = await schedule(await approve(await draft(f.lead)),shift(morning,48));
    await assert.rejects(as(other,'select public.cancel_offline_sequence_step($1)',[fj]),/step unavailable/);
    await as(editor,'select public.cancel_offline_sequence_step($1)',[fj]);
    await as(editor,'select public.cancel_offline_sequence_step($1)',[fj]);
    assert.equal((await status(fj)).cancel_reason,'manual');

    // An opt-out and stale permission cannot be bypassed by a new draft or tick.
    const i = await makeLead('india');
    const ij = await schedule(await approve(await draft(i.lead)),shift(morning,48));
    await as(editor,'select public.record_offline_mail_reply($1,$2,$3,now(),true)',[i.lead,'optout-india',i.email]);
    assert.equal((await status(ij)).state,'cancelled');
    assert.equal((await one(owner,'select reason from public.agency_mail_suppressions where recipient_email=$1',[i.email])).reason,'opt_out');
    await assert.rejects(approve(await draft(i.lead)),/contact is paused/);
    const k = await makeLead('kilo');
    const kj = await schedule(await approve(await draft(k.lead)),shift(morning,48));
    await db.query('update public.agency_leads set permission_expires_at=now() where id=$1',[k.lead]);
    assert.equal(await tick(shift(morning,48)),0);
    assert.equal((await status(kj)).cancel_reason,'stale');
    const l = await makeLead('lima');
    const original = await approve(await draft(l.lead));
    const lj = await schedule(original,shift(morning,48));
    await draft(l.lead); // no replacement job; scheduler itself must refuse old version
    assert.equal(await tick(shift(morning,48)),0);
    assert.equal((await status(lj)).cancel_reason,'stale');
    const m = await makeLead('mike');
    const ma = await approve(await draft(m.lead));
    await assert.rejects(schedule(ma,shift(morning,24*10)),/reviewed time range/);
    await assert.rejects(schedule(ma,shift(new Date(),-2)),/reviewed time range/);

    // Independent workspace gets its own quota, even with the same synthetic recipient.
    const westLead = await makeLead('alpha',w,other);
    const westApproval = await approve(await draft(westLead.lead,other),other);
    await config(false,1,'Asia/Kolkata',other,w);
    const westStep = await schedule(westApproval,early,other);
    assert.equal(await tick(morning,w,other),1);
    assert.equal((await one(other,'select state from public.agency_mail_sequence_steps where id=$1',[westStep])).state,'simulated');
    assert.deepEqual(await as(other,'select * from public.agency_mail_sequence_steps where workspace_id=$1',[n]),[]);
    // Revocation/restoration does not resurrect either a queue actor or review.
    const g = await makeLead('golf');
    const gj = await schedule(await approve(await draft(g.lead)),shift(morning,48));
    await db.query('update public.agency_memberships set active=false where user_id=$1',[editor]);
    await db.query('update public.agency_memberships set active=true where user_id=$1',[editor]);
    assert.equal(await tick(shift(morning,48)),0);
    assert.equal((await status(gj)).cancel_reason,'stale');
    const h = await makeLead('hotel');
    const hj = await schedule(await approve(await draft(h.lead)),shift(morning,48),owner);
    await db.query('update public.agency_memberships set active=false where user_id=$1',[owner]);
    await db.query('update public.agency_memberships set active=true where user_id=$1',[owner]);
    assert.equal(await tick(shift(morning,48)),0);
    assert.equal((await status(hj)).cancel_reason,'stale');
    await assert.rejects(tick(morning,w,owner),/workspace unavailable/);
    assert.deepEqual(await as(other,'select * from public.agency_mail_sequence_steps where workspace_id=$1',[n]),[]);
    assert.equal((await one(owner,"select count(*)::int as n from public.agency_mail_sequence_steps where state='simulated'")).n,3);
  } finally { await db.close(); }
});
