import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const ids = [1,2,3,4].map((n) => `60000000-0000-4000-8000-00000000000${n}`);
test('offline approval, held outbox, suppression and reply are tenant scoped', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    for (const name of (await readdir(new URL('../supabase/migrations/',import.meta.url)))
      .filter((name) => name.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`,import.meta.url),'utf8'));
    await db.query('insert into auth.users values ($1),($2),($3),($4)',ids);
    const asUser = (id,work) => db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
      return work(tx);
    });
    const n = (await asUser(ids[0],(tx) => tx.query("select public.create_agency_workspace('North') as id"))).rows[0].id;
    const w = (await asUser(ids[1],(tx) => tx.query("select public.create_agency_workspace('West') as id"))).rows[0].id;
    await db.query("insert into public.agency_memberships values ($1,$2,'editor',true),($1,$3,'viewer',true)",[n,ids[2],ids[3]]);
    const lead = (await asUser(ids[0],(tx) => tx.query(`insert into public.agency_leads
      (workspace_id,company,domain,service,contact_email,source_kind,source_reference,permission_expires_at)
      values ($1,'Acme','acme.example.test','Design','buyer@acme.example.test','agency_csv',
      'Authorized export',now()+interval '1 day') returning id`,[n]))).rows[0].id;
    const approve = `insert into public.agency_mail_approvals
      (workspace_id,lead_id,recipient_email,subject,body)
      values ($1,$2,'buyer@acme.example.test','Exact subject','Exact body') returning id`;
    const approval = (await asUser(ids[0],(tx) => tx.query(approve,[n,lead]))).rows[0].id;
    await assert.rejects(asUser(ids[0],(tx) => tx.query(`insert into public.agency_mail_approvals
      (workspace_id,lead_id,recipient_email,subject,body)
      values ($1,$2,'other@example.test','Exact subject','Exact body')`,[n,lead])));
    await assert.rejects(asUser(ids[1],(tx) => tx.query(approve,[n,lead])));
    await assert.rejects(asUser(ids[3],(tx) => tx.query(approve,[n,lead])));
    await assert.rejects(asUser(ids[2],(tx) => tx.query(approve,[n,lead])), /active owner/);
    await assert.rejects(asUser(ids[0],(tx) => tx.query(
      "update public.agency_mail_approvals set body='Changed' where id=$1",[approval])));
    assert.equal((await asUser(ids[1],(tx) => tx.query(
      'select * from public.agency_mail_approvals where id=$1',[approval]))).rows.length,0);
    await assert.rejects(asUser(ids[1],(tx) => tx.query('select public.hold_approved_mail($1)',[approval])));
    await assert.rejects(asUser(ids[3],(tx) => tx.query('select public.hold_approved_mail($1)',[approval])));
    const held = (await asUser(ids[2],(tx) => tx.query(
      'select public.hold_approved_mail($1) as id',[approval]))).rows[0].id;
    assert.equal((await asUser(ids[0],(tx) => tx.query(
      'select public.hold_approved_mail($1) as id',[approval]))).rows[0].id,held);
    assert.equal((await asUser(ids[0],(tx) => tx.query(
      'select state from public.agency_mail_outbox where id=$1',[held]))).rows[0].state,'held');
    await assert.rejects(asUser(ids[0],(tx) => tx.query(
      "update public.agency_mail_outbox set state='sent' where id=$1",[held])));
    await asUser(ids[0],(tx) => tx.query(`insert into public.agency_mail_suppressions
      (workspace_id,recipient_email,reason) values ($1,'buyer@acme.example.test','opt_out')`,[n]));
    await assert.rejects(asUser(ids[0],(tx) => tx.query('select public.hold_approved_mail($1)',[approval])));
    await asUser(ids[2],(tx) => tx.query(`insert into public.agency_mail_replies
      (workspace_id,lead_id,sender_email,external_message_id,received_at)
      values ($1,$2,'buyer@acme.example.test','reply-001',now())`,[n,lead]));
    await assert.rejects(asUser(ids[2],(tx) => tx.query(`insert into public.agency_mail_replies
      (workspace_id,lead_id,sender_email,external_message_id,received_at)
      values ($1,$2,'buyer@acme.example.test','reply-001',now())`,[n,lead])));
    assert.equal((await asUser(ids[1],(tx) => tx.query(
      'select * from public.agency_mail_replies where workspace_id=$1',[n]))).rows.length,0);
    const one = async (actor, sql, params = []) => (await asUser(actor,
      (tx) => tx.query(sql,params))).rows[0];
    const createLead = async (workspace, actor, email) => (await one(actor, `insert into public.agency_leads
      (workspace_id,company,domain,service,contact_email,source_kind,source_reference,permission_expires_at)
      values ($1,'Fixture Co','fixture.example.test','Design',$2,'agency_csv',
      'Authorized export',now()+interval '1 day') returning id`,[workspace,email])).id;
    const makeApproval = async (workspace,actor,leadId,email,body) => (await one(actor,
      `insert into public.agency_mail_approvals(workspace_id,lead_id,recipient_email,subject,body)
       values ($1,$2,$3,'Exact subject',$4) returning id`,[workspace,leadId,email,body])).id;
    const hold = async (actor,approvalId) => (await one(actor,
      'select public.hold_approved_mail($1) as id',[approvalId])).id;
    const state = (id) => one(ids[0],
      'select state,cancel_reason from public.agency_mail_outbox where id=$1',[id]);
    assert.deepEqual(await state(held),{state:'cancelled',cancel_reason:'suppression'});

    // A replacement snapshot requires its own review and cancels the old hold.
    const secondEmail = 'second@fixture.example.test';
    const secondLead = await createLead(n,ids[0],secondEmail);
    const firstReview = await makeApproval(n,ids[0],secondLead,secondEmail,'Version 1');
    const firstHold = await hold(ids[2],firstReview);
    const secondReview = await makeApproval(n,ids[0],secondLead,secondEmail,'Version 2');
    assert.deepEqual(await state(firstHold),{state:'cancelled',cancel_reason:'superseded'});
    assert.ok((await one(ids[0],'select invalidated_at from public.agency_mail_approvals where id=$1',[firstReview])).invalidated_at);
    await assert.rejects(hold(ids[2],firstReview), /approval unavailable/);
    const secondHold = await hold(ids[2],secondReview);
    assert.equal(await hold(ids[0],secondReview),secondHold);

    // A mismatched sender, viewer and foreign workspace cannot create a reply.
    const receipt = async (actor,leadId,event,sender,time,optOut=false) => (await one(actor,
      'select public.record_offline_mail_reply($1,$2,$3,$4,$5) as id',
      [leadId,event,sender,time,optOut])).id;
    const recent = '2025-01-02T12:00:00Z', older = '2025-01-01T12:00:00Z';
    await assert.rejects(receipt(ids[1],secondLead,'recent-event',secondEmail,recent), /lead unavailable/);
    await assert.rejects(receipt(ids[3],secondLead,'recent-event',secondEmail,recent), /lead unavailable/);
    await assert.rejects(receipt(ids[2],secondLead,'recent-event','forged@fixture.example.test',recent), /sender/);
    assert.deepEqual(await state(secondHold),{state:'held',cancel_reason:null});
    const reply = await receipt(ids[2],secondLead,'recent-event',secondEmail,recent);
    assert.equal(await receipt(ids[0],secondLead,'recent-event',secondEmail,recent),reply);
    assert.deepEqual(await state(secondHold),{state:'cancelled',cancel_reason:'reply'});
    await assert.rejects(hold(ids[0],secondReview), /contact is paused/);
    await assert.rejects(receipt(ids[2],secondLead,'recent-event',secondEmail,older), /ID collision/);

    // An older opt-out is never ignored after a newer reply.
    const optOut = await receipt(ids[2],secondLead,'older-event',secondEmail,older,true);
    assert.equal(await receipt(ids[0],secondLead,'older-event',secondEmail,older,true),optOut);
    assert.equal((await one(ids[0],
      'select reason from public.agency_mail_suppressions where workspace_id=$1 and recipient_email=$2',
      [n,secondEmail])).reason,'opt_out');
    assert.equal(Number((await one(ids[0],
      'select count(*) from public.agency_mail_replies where lead_id=$1',[secondLead])).count),2);
    assert.equal((await asUser(ids[1],(tx) => tx.query(
      'select * from public.agency_mail_suppressions where workspace_id=$1',[n]))).rows.length,0);
    // Deduplication is workspace-scoped.
    const westLead = await createLead(w,ids[1],secondEmail);
    assert.notEqual(await receipt(ids[1],westLead,'recent-event',secondEmail,recent),reply);

    // The owner approval and source must still be current when an editor tries to hold.
    const thirdEmail = 'third@fixture.example.test';
    const thirdLead = await createLead(n,ids[0],thirdEmail);
    const thirdReview = await makeApproval(n,ids[0],thirdLead,thirdEmail,'Review');
    await db.query('update public.agency_memberships set active=false where user_id=$1',[ids[0]]);
    await assert.rejects(hold(ids[2],thirdReview), /approval unavailable/);
    await db.query('update public.agency_memberships set active=true where user_id=$1',[ids[0]]);
    await db.query("update public.agency_leads set permission_expires_at=now()-interval '1 second' where id=$1",[thirdLead]);
    await assert.rejects(hold(ids[2],thirdReview), /approval unavailable/);
    await db.query("update public.agency_leads set permission_expires_at=now()+interval '1 day' where id=$1",[thirdLead]);
    await db.query("update public.agency_mail_approvals set approved_at=now()-interval '8 days' where id=$1",[thirdReview]);
    await assert.rejects(hold(ids[2],thirdReview), /approval unavailable/);
    await db.query('update public.agency_memberships set active=false where user_id=$1',[ids[2]]);
    assert.equal((await asUser(ids[2],(tx) => tx.query(
      'select * from public.agency_mail_outbox where id=$1',[held]))).rows.length,0);
    await assert.rejects(asUser(ids[2],(tx) => tx.query('select public.hold_approved_mail($1)',[approval])));
    assert.notEqual(n,w);
  } finally { await db.close(); }
});
