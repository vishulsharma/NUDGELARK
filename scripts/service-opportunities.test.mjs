import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("manual and source service snapshots isolate revisions and gate the CRM on fresh open work", async () => {
  const db = new PGlite();
  const users = [1, 2, 3, 4].map((n) => `61000000-0000-4000-8000-00000000000${n}`);
  const [owner, foreign, editor, viewer] = users;
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const dir = new URL("../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
      await db.exec(await readFile(new URL(file, dir), "utf8"));
    await db.query("insert into auth.users values ($1),($2),($3),($4)", users);
    const query = (user, sql, args = []) => db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
      return (await tx.query(sql, args)).rows;
    });
    const [north] = await query(owner, "select public.create_agency_workspace('North') as id");
    await query(foreign, "select public.create_agency_workspace('West')");
    await db.query(`insert into public.agency_memberships(workspace_id,user_id,role)
      values ($1,$2,'editor'),($1,$3,'viewer')`, [north.id, editor, viewer]);
    const create = async (source = null) => (await query(owner, `insert into public.agency_opportunities
      (workspace_id,company,title,service,brief,source_reference,permission_basis,source_id,external_item_id)
      values ($1,'Synthetic Co','Marketing','Website, SEO, reels','Synthetic multi-service opportunity',
      'Buyer brief #1','direct_request',$2,$3) returning id`, [north.id, source, source && 'item-1']))[0].id;
    const lead = await create();
    const read = async (actor, id = lead) =>
      (await query(actor, "select * from public.opportunity_service_reviews(array[$1::uuid])", [id]))[0];
    const save = (actor, revision, items, id = lead, age = 1, lifetime = 2) =>
      query(actor, `select public.record_service_review($1,$2,'Buyer update #2',
      now() - $3 * interval '1 hour',now() + $4 * interval '1 hour',$5) as version`,
      [id, revision, age, lifetime, JSON.stringify(items)]);
    const deal = (id) => query(owner, "select public.create_deal_from_opportunity($1) as id", [id]);
    const qualify = (id) => query(owner, "update public.agency_opportunities set status='qualified' where id=$1", [id]);
    const initial = ["Website", "SEO", "Reels"].map((name) => ({ name, status: "open" }));
    assert.deepEqual((await read(viewer)).services, []);
    await qualify(lead);
    await assert.rejects(deal(lead));
    for (const actor of [foreign, viewer]) await assert.rejects(save(actor, 0, initial));
    for (const bad of [[], null, [{ name: "SEO" }], [{ name: "SEO", status: null }],
      [{ name: "SEO", status: "sold" }], [...initial, { name: " Seo ", status: "filled" }]])
      await assert.rejects(save(owner, 0, bad));
    await assert.rejects(save(owner, 0, initial, lead, -1));
    await assert.rejects(save(owner, 0, initial, lead, 1, -1));
    await assert.rejects(save(owner, 0, initial, lead, 1, 730));
    assert.equal((await save(editor, 0, initial, lead, 3))[0].version, 1);
    assert.equal(await read(foreign), undefined);
    assert.deepEqual((await read(owner)).services, initial);
    const revised = [{ name: "Website", status: "filled" }, initial[1], { name: "Reels", status: "unknown" }];
    await save(owner, 1, revised);
    await assert.rejects(save(editor, 1, initial));
    await assert.rejects(save(editor, 2, initial, lead, 4));
    await assert.rejects(query(owner, "update public.agency_service_reviews set services='[]'"));
    const latest = await read(viewer);
    assert.equal(latest.revision, 2);
    assert.deepEqual(latest.services.filter((item) => item.status === "open"), [initial[1]]);
    assert.deepEqual(await deal(lead), await deal(lead));
    await db.query("update public.agency_memberships set active=false where user_id=$1", [editor]);
    await assert.rejects(save(editor, 2, initial));
    assert.equal(await read(editor), undefined);

    const [source] = await query(owner, `insert into public.agency_sources
      (workspace_id,kind,label,permission_basis,permission_evidence,permission_expires_at)
      values ($1,'agency_inbound','North inbound','direct_request','Synthetic permit',now()+interval '1 day')
      returning id`, [north.id]);
    const toggle = (enabled) => query(owner, "update public.agency_sources set enabled=$1 where id=$2", [enabled, source.id]);
    await toggle(true);
    const imported = await create(source.id);
    await qualify(imported);
    await save(owner, 0, initial, imported, 4);
    await save(owner, 1, [{ name: "SEO", status: "filled" }], imported, 3);
    await assert.rejects(deal(imported));
    await save(owner, 2, revised, imported, 2);
    await toggle(false);
    assert.equal((await read(owner, imported)).permitted, false);
    await assert.rejects(save(owner, 3, initial, imported));
    await assert.rejects(deal(imported));
    await toggle(true);
    await db.query(`update public.agency_service_reviews set recorded_at = now() - interval '1 hour',
      expires_at = now() - interval '30 minutes' where opportunity_id=$1 and revision=3`, [imported]);
    assert.equal((await read(owner, imported)).services[1].status, "expired");
    await assert.rejects(deal(imported));
  } finally {
    await db.close();
  }
});
