import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const users = [1,2,3,4].map((n) => `50000000-0000-4000-8000-00000000000${n}`);
test('signals enforce source, freshness, lead tenant, replay and revocation', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    for (const name of (await readdir(new URL('../supabase/migrations/', import.meta.url)))
      .filter((name) => name.endsWith('.sql') && name < '20261225120000_signal_parent_permission.sql').sort())
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url),'utf8'));
    await db.query('insert into auth.users values ($1),($2),($3),($4)',users);
    const asUser = (id,work) => db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
      return work(tx);
    });
    const north = (await asUser(users[0],(tx) => tx.query(
      "select public.create_agency_workspace('North') as id"))).rows[0].id;
    const west = (await asUser(users[1],(tx) => tx.query(
      "select public.create_agency_workspace('West') as id"))).rows[0].id;
    await db.query("insert into public.agency_memberships values ($1,$2,'editor',true),($1,$3,'viewer',true)",
      [north,users[2],users[3]]);
    const leadSql = `insert into public.agency_leads(workspace_id,company,domain,service,
      source_kind,source_reference,permission_expires_at)
      values ($1,'Acme','acme.example.test','Design','agency_csv','Approved export',now()+interval '1 day') returning id`;
    const lead = (await asUser(users[0],(tx) => tx.query(leadSql,[north]))).rows[0].id;
    const westLead = (await asUser(users[1],(tx) => tx.query(leadSql,[west]))).rows[0].id;
    const insert = `insert into public.agency_signals(workspace_id,lead_id,signal_kind,
      headline,evidence_reference,source_kind,source_record_id,permission_reference,
      permission_expires_at,observed_at,expires_at)
      values ($1,$2,'hiring','New design team roles','Agency supplied hiring brief',
      'agency_observation',$3,'Agency has permission for internal evaluation',
      now()+interval '1 day',now()-interval '1 hour',now()+interval '1 day') returning id`;
    const id = (await asUser(users[2],(tx) => tx.query(insert,[north,lead,'obs-001']))).rows[0].id;
    const forwardMigration = new URL('../supabase/migrations/20261225120000_signal_parent_permission.sql', import.meta.url);
    await db.transaction(async (tx) => tx.exec(await readFile(forwardMigration, 'utf8')));
    assert.equal((await asUser(users[0], (tx) => tx.query(
      'select lead_id from public.agency_signals where id=$1', [id]
    ))).rows[0].lead_id, lead);
    await asUser(users[2], (tx) => tx.query(insert, [north, lead, 'obs-after-upgrade']));
    assert.equal((await asUser(users[3],(tx) => tx.query(
      'select mock from public.agency_signals where id=$1',[id]))).rows[0].mock,false);
    assert.equal((await asUser(users[1],(tx) => tx.query(
      'select * from public.agency_signals where id=$1',[id]))).rows.length,0);
    await assert.rejects(asUser(users[1],(tx) => tx.query(insert,[north,lead,'obs-west'])));
    await assert.rejects(asUser(users[3],(tx) => tx.query(insert,[north,lead,'obs-viewer'])));
    await assert.rejects(asUser(users[0],(tx) => tx.query(insert,[north,lead,'obs-001'])));
    await assert.rejects(asUser(users[0],(tx) => tx.query(insert,[north,westLead,'obs-cross'])));
    await assert.rejects(asUser(users[0],(tx) => tx.query(
      `insert into public.agency_signals(workspace_id,lead_id,signal_kind,headline,
       evidence_reference,source_kind,source_record_id,permission_reference,
       permission_expires_at,observed_at,expires_at)
       values ($1,$2,'news','Old funding news','Agency supplied article',
       'agency_observation','old-001','Agency permission',
       now()+interval '1 day',now()-interval '2 days',now()-interval '1 day')`,[north,lead])));
    await assert.rejects(asUser(users[0],(tx) => tx.query(
      `insert into public.agency_signals(workspace_id,lead_id,signal_kind,headline,
       evidence_reference,source_kind,source_record_id,permission_reference,
       permission_expires_at,observed_at,expires_at)
       values ($1,$2,'website','Website changed','Agency supplied screenshot',
       'agency_observation','expired-001','Expired permission',
       now()-interval '1 day',now()-interval '1 hour',now()+interval '1 day')`,[north,lead])));
    await assert.rejects(asUser(users[0],(tx) => tx.query(
      "update public.agency_signals set headline='Forged' where id=$1",[id])));
    await db.query("update public.agency_leads set permission_expires_at=now()-interval '1 second' where id=$1",[lead]);
    await assert.rejects(
      asUser(users[0],(tx) => tx.query(insert,[north,lead,'obs-expired-parent'])),
      /Signal lead unavailable or out of scope/
    );
    await db.query("update public.agency_leads set permission_expires_at=now()+interval '1 day' where id=$1",[lead]);
    const mockLead = (await asUser(users[0], (tx) => tx.query(
      `insert into public.agency_leads(workspace_id, company, domain, service,
        source_kind, source_reference, license_ref, provider_record_id, permission_expires_at)
       values ($1, 'Mock Co', 'mock.example.test', 'Design', 'licensed_provider_mock',
        'Offline fixture', 'synthetic-license-for-tests', 'mock-001', now()+interval '1 day')
       returning id`, [north]
    ))).rows[0].id;
    await assert.rejects(
      asUser(users[0], (tx) => tx.query(insert, [north, mockLead, 'obs-mock-parent'])),
      /Signal lead unavailable or out of scope/
    );
    await db.query('update public.agency_memberships set active=false where user_id=$1',[users[2]]);
    assert.equal((await asUser(users[2],(tx) => tx.query(
      'select * from public.agency_signals where id=$1',[id]))).rows.length,0);
    await assert.rejects(asUser(users[2],(tx) => tx.query(insert,[north,lead,'obs-revoked'])));
  } finally { await db.close(); }
});
