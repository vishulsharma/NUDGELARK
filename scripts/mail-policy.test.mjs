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
    await db.query('update public.agency_memberships set active=false where user_id=$1',[ids[2]]);
    assert.equal((await asUser(ids[2],(tx) => tx.query(
      'select * from public.agency_mail_outbox where id=$1',[held]))).rows.length,0);
    await assert.rejects(asUser(ids[2],(tx) => tx.query('select public.hold_approved_mail($1)',[approval])));
    assert.notEqual(n,w);
  } finally { await db.close(); }
});
