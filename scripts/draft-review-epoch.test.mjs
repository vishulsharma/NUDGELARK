import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const migrationName = "20261225080000_draft_review_membership_epoch.sql";
const [owner, coOwner, outsider] = [1, 2, 3].map((n) => `88000000-0000-4000-8000-00000000000${n}`);

test("draft approval cannot revive after membership authority is withdrawn or restored", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const directory = new URL("../supabase/migrations/", import.meta.url);
    for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql") && name < migrationName).sort()) {
      await db.exec(await readFile(new URL(name, directory), "utf8"));
    }
    await db.query("insert into auth.users values ($1),($2),($3)", [owner, coOwner, outsider]);
    const asUser = (id, sql, params = []) => db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
      return tx.query(sql, params);
    });
    const one = async (id, sql, params = []) => (await asUser(id, sql, params)).rows[0];
    const workspace = (await one(owner, "select public.create_agency_workspace('North') as id")).id;
    await one(outsider, "select public.create_agency_workspace('South') as id");
    await db.query("insert into public.agency_memberships(workspace_id,user_id,role) values($1,$2,'owner')", [workspace, coOwner]);
    const lead = (await one(owner, `insert into public.agency_leads(workspace_id,company,domain,service,
      contact_email,source_kind,source_reference,permission_expires_at)
      values ($1,'Acme','acme.example.test','Design','contact@acme.example.test',
      'agency_csv','Authorized export',now()+interval '1 day') returning id`, [workspace])).id;
    await one(owner, "select public.set_imported_lead_review($1,'qualified')", [lead]);
    const generate = async () => (await one(owner, "select public.create_lead_draft($1,'email','standard') as id", [lead])).id;
    const approve = (actor, version) => one(actor, "select public.review_lead_draft($1,'approved')", [version]);
    const valid = async (version, actor = owner) =>
      (await one(actor, "select nudge_private.draft_content_review_current($1) as valid", [version])).valid;
    const current = () => one(owner, "select review_decision,review_is_current from public.agency_current_drafts where lead_id=$1", [lead]);

    // Pre-migration agreements are historical, not silently re-authorized.
    const historical = await generate();
    await approve(coOwner, historical);
    assert.equal(await valid(historical), true);
    await db.exec(await readFile(new URL(migrationName, directory), "utf8"));
    assert.deepEqual(await current(), { review_decision: "approved", review_is_current: false });
    await assert.rejects(approve(coOwner, historical));

    const first = await generate();
    await approve(coOwner, first);
    assert.equal(await valid(first), true);
    assert.equal(await valid(first, outsider), false);
    await assert.rejects(asUser(coOwner, "update public.agency_memberships set authorization_epoch=gen_random_uuid() where user_id=$1", [coOwner]));
    await assert.rejects(asUser(coOwner, "update public.agency_draft_reviews set reviewer_epoch=gen_random_uuid() where draft_version_id=$1", [first]));

    await db.query("update public.agency_memberships set active=false where workspace_id=$1 and user_id=$2", [workspace, coOwner]);
    assert.equal(await valid(first), false);
    await db.query("update public.agency_memberships set active=true where workspace_id=$1 and user_id=$2", [workspace, coOwner]);
    assert.equal(await valid(first), false);
    await assert.rejects(approve(coOwner, first));
    await assert.rejects(approve(owner, first));

    const second = await generate();
    await approve(coOwner, second);
    assert.equal(await valid(second), true);
    await db.query("update public.agency_memberships set role='owner' where workspace_id=$1 and user_id=$2", [workspace, coOwner]);
    assert.equal(await valid(second), true, "no-op role updates preserve authorization");
    await db.query("update public.agency_memberships set role='editor' where workspace_id=$1 and user_id=$2", [workspace, coOwner]);
    assert.equal(await valid(second), false);
    await db.query("update public.agency_memberships set role='owner' where workspace_id=$1 and user_id=$2", [workspace, coOwner]);
    assert.equal(await valid(second), false);
    await assert.rejects(approve(coOwner, second));

    const third = await generate();
    await approve(coOwner, third);
    assert.equal(await valid(third), true);
    await db.query("delete from public.agency_memberships where workspace_id=$1 and user_id=$2", [workspace, coOwner]);
    assert.equal(await valid(third), false);
    await db.query("insert into public.agency_memberships(workspace_id,user_id,role) values($1,$2,'owner')", [workspace, coOwner]);
    assert.equal(await valid(third), false);
    await assert.rejects(approve(owner, third));

    const fresh = await generate();
    await approve(coOwner, fresh);
    assert.equal(await valid(fresh), true);
    assert.deepEqual(await current(), { review_decision: "approved", review_is_current: true });
  } finally {
    await db.close();
  }
});
