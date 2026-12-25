import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const north = '40000000-0000-4000-8000-000000000001';
const west = '40000000-0000-4000-8000-000000000002';
const editor = '40000000-0000-4000-8000-000000000003';
const viewer = '40000000-0000-4000-8000-000000000004';

test('lead dedup, provenance, verification and two-tenant isolation', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    for (const name of (await readdir(new URL('../supabase/migrations/', import.meta.url)))
      .filter((name) => name.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url),'utf8'));
    await db.query('insert into auth.users values ($1),($2),($3),($4)',[north,west,editor,viewer]);
    const asUser = (id,work) => db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
      return work(tx);
    });
    const n = (await asUser(north,(tx) => tx.query(
      "select public.create_agency_workspace('North') as id"))).rows[0].id;
    const w = (await asUser(west,(tx) => tx.query(
      "select public.create_agency_workspace('West') as id"))).rows[0].id;
    await db.query("insert into public.agency_memberships values ($1,$2,'editor',true),($1,$3,'viewer',true)",
      [n,editor,viewer]);
    const csv = `insert into public.agency_leads(workspace_id,company,domain,service,
      contact_email,source_kind,source_reference,permission_expires_at)
      values ($1,'Acme Studio','acme.example.test','Web design',
      'buyer@acme.example.test','agency_csv','Permitted agency export',now()+interval '1 day')`;
    await asUser(north,(tx) => tx.query(csv,[n]));
    await assert.rejects(asUser(north,(tx) => tx.query(csv,[n])));
    await asUser(north,(tx) => tx.query(
      `insert into public.agency_leads(workspace_id,company,domain,service,
       contact_email,source_kind,source_reference,permission_expires_at)
       values ($1,'Acme Studio','acme.example.test','Web design',
       'second@acme.example.test','agency_csv','Permitted agency export',now()+interval '1 day')`,[n]));
    await assert.rejects(asUser(north,(tx) => tx.query(
      `insert into public.agency_leads(workspace_id,company,domain,service,
       contact_email,source_kind,source_reference,permission_expires_at)
       values ($1,'Other Studio','other.example.test','Web design',
       'buyer@acme.example.test','agency_csv','Permitted agency export',now()+interval '1 day')`,[n])));
    await asUser(west,(tx) => tx.query(csv,[w]));
    assert.equal((await asUser(west,(tx) => tx.query(
      'select count(*)::int as n from public.agency_leads where workspace_id=$1',[n]
    ))).rows[0].n,0);
    await assert.rejects(asUser(west,(tx) => tx.query(csv,[n])));
    const provider = `insert into public.agency_leads(workspace_id,company,domain,service,
      contact_email,source_kind,source_reference,license_ref,provider_record_id,permission_expires_at)
      values ($1,'North Retail','north.example.test','Design',null,
      'licensed_provider_mock','Synthetic licensed fixture','Mock license L1','record_001',now()+interval '1 day') returning id`;
    const id = (await asUser(editor,(tx) => tx.query(provider,[n]))).rows[0].id;
    await assert.rejects(asUser(editor,(tx) => tx.query(provider,[n])));
    await assert.rejects(asUser(editor,(tx) => tx.query(
      `insert into public.agency_leads(workspace_id,company,domain,service,
       source_kind,source_reference,provider_record_id,permission_expires_at)
       values ($1,'Other','other.example.test','Design','licensed_provider_mock',
       'Synthetic fixture','record_002',now()+interval '1 day')`,[n])));
    await assert.rejects(asUser(editor,(tx) => tx.query(
      `insert into public.agency_leads(workspace_id,company,domain,service,
       source_kind,source_reference,permission_expires_at)
       values ($1,'Expired','expired.example.test','Design','agency_csv',
       'Expired export',now()-interval '1 day')`,[n])));
    assert.equal((await asUser(viewer,(tx) => tx.query(
      'select mock,verification_status from public.agency_leads where id=$1',[id]
    ))).rows[0].verification_status,'unknown');
    await assert.rejects(asUser(north,(tx) => tx.query(
      "update public.agency_leads set verification_status='valid' where domain='acme.example.test'")));
    await asUser(editor,(tx) => tx.query(
      "update public.agency_leads set verification_status='unknown' where id=$1",[id]));
    assert.ok((await asUser(north,(tx) => tx.query(
      'select verification_checked_at from public.agency_leads where id=$1',[id]
    ))).rows[0].verification_checked_at);
    assert.equal((await asUser(viewer,(tx) => tx.query(
      "update public.agency_leads set verification_status='valid' where id=$1",[id]
    ))).affectedRows,0);
    await asUser(editor,(tx) => tx.query(
      "update public.agency_leads set verification_status='risky' where id=$1",[id]));
    assert.equal((await asUser(north,(tx) => tx.query(
      'select verification_status,verification_checked_at from public.agency_leads where id=$1',[id]
    ))).rows[0].verification_status,'risky');
    await assert.rejects(asUser(editor,(tx) => tx.query(
      'update public.agency_leads set domain=$2 where id=$1',[id,'stolen.example.test'])));
    await db.query('update public.agency_memberships set active=false where user_id=$1',[editor]);
    assert.equal((await asUser(editor,(tx) => tx.query(
      'select * from public.agency_leads where id=$1',[id]
    ))).rows.length,0);
    assert.equal((await asUser(editor,(tx) => tx.query(
      "update public.agency_leads set verification_status='valid' where id=$1",[id]
    ))).affectedRows,0);
  } finally { await db.close(); }
});
