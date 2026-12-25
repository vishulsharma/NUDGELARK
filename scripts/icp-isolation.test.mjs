import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const north = '30000000-0000-4000-8000-000000000001';
const west = '30000000-0000-4000-8000-000000000002';
const editor = '30000000-0000-4000-8000-000000000003';
const viewer = '30000000-0000-4000-8000-000000000004';
const evidence = JSON.stringify({version:1,dimensions:{
  industries:[{value:'Retail',count:2}], regions:[{value:'Mumbai',count:3}],
  services:[{value:'Web design',count:2}], size_bands:[],
}});

test('durable ICP access, shape, editing, and revocation across tenants', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const migrations = (await readdir(new URL('../supabase/migrations/', import.meta.url)))
      .filter((name) => name.endsWith('.sql')).sort();
    for (const name of migrations) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    }
    await db.query('insert into auth.users values ($1),($2),($3),($4)',
      [north,west,editor,viewer]);
    const asUser = (id, work) => db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
      return work(tx);
    });
    const n = (await asUser(north, (tx) => tx.query(
      "select public.create_agency_workspace('North') as id"))).rows[0].id;
    const w = (await asUser(west, (tx) => tx.query(
      "select public.create_agency_workspace('West') as id"))).rows[0].id;
    await db.query("insert into public.agency_memberships values ($1,$2,'editor',true),($1,$3,'viewer',true)",
      [n,editor,viewer]);
    const insert = `insert into public.agency_icps
      (workspace_id,name,industries,regions,services,size_bands,sample_size,source_evidence)
      values ($1,'Retail customers','Retail','Mumbai','Web design',null,3,$2::jsonb)`;
    await asUser(north, (tx) => tx.query(insert,[n,evidence]));
    assert.equal((await asUser(viewer, (tx) => tx.query(
      'select sample_size,source_kind,size_bands from public.agency_icps where workspace_id=$1',[n]
    ))).rows[0].sample_size,3);
    assert.equal((await asUser(west, (tx) => tx.query(
      'select * from public.agency_icps where workspace_id=$1',[n]
    ))).rows.length,0);
    await assert.rejects(asUser(west, (tx) => tx.query(insert,[n,evidence])));
    await assert.rejects(asUser(viewer, (tx) => tx.query(insert,[w,evidence])));
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "update public.agency_icps set name='Stolen' where workspace_id=$1",[n]
    ))).affectedRows,0);
    await asUser(editor, (tx) => tx.query(
      "update public.agency_icps set regions='Mumbai, Pune' where workspace_id=$1",[n]));
    assert.equal((await asUser(north, (tx) => tx.query(
      'select regions from public.agency_icps where workspace_id=$1',[n]
    ))).rows[0].regions,'Mumbai, Pune');
    await assert.rejects(asUser(editor, (tx) => tx.query(
      'update public.agency_icps set updated_by=$2 where workspace_id=$1',[n,west])));
    await assert.rejects(asUser(editor, (tx) => tx.query(
      'update public.agency_icps set workspace_id=$2 where workspace_id=$1',[n,w])));
    await assert.rejects(asUser(editor, (tx) => tx.query(
      'update public.agency_icps set sample_size=2 where workspace_id=$1',[n])));
    await assert.rejects(asUser(editor, (tx) => tx.query(
      "update public.agency_icps set source_evidence='{}'::jsonb where workspace_id=$1",[n])));
    await assert.rejects(asUser(editor, (tx) => tx.query(
      'update public.agency_icps set source_evidence=$2::jsonb where workspace_id=$1',
      [n,JSON.stringify({version:1,dimensions:{industries:[{value:'raw',count:1,customer_email:'x@example.com'}],regions:[],services:[],size_bands:[]}})])));
    await db.query('update public.agency_memberships set active=false where user_id=$1',[editor]);
    assert.equal((await asUser(editor, (tx) => tx.query(
      'select * from public.agency_icps where workspace_id=$1',[n]
    ))).rows.length,0);
    assert.equal((await asUser(editor, (tx) => tx.query(
      "update public.agency_icps set name='Stolen' where workspace_id=$1",[n]
    ))).affectedRows,0);
    await db.query('delete from auth.users where id=$1',[editor]);
    assert.equal((await asUser(north, (tx) => tx.query(
      'select updated_by from public.agency_icps where workspace_id=$1',[n]
    ))).rows[0].updated_by,null);
  } finally { await db.close(); }
});
