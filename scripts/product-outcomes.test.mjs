import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("lead outcomes reconcile one current record per lead, subject to tenant and source access", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const migrations = new URL("../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(migrations))
      .filter((name) => name.endsWith(".sql"))
      .sort())
      await db.exec(await readFile(new URL(file, migrations), "utf8"));

    const users = [1, 2, 3].map(
      (n) => `40000000-0000-4000-8000-00000000000${n}`,
    );
    const [owner, viewer, foreign] = users;
    await db.query("insert into auth.users values ($1),($2),($3)", users);
    const run = (actor, sql, args = []) =>
      db.transaction(async (tx) => {
        await tx.exec("set local role authenticated");
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
          actor,
        ]);
        return (await tx.query(sql, args)).rows[0]?.result;
      });
    const report = (actor) =>
      run(actor, "select public.product_outcomes() as result");
    const empty = {
      imported: 0,
      qualified: 0,
      archived: 0,
      approved: 0,
      crm: 0,
      won: 0,
      signals: [],
    };
    await assert.rejects(
      db.transaction((tx) =>
        tx.exec("set local role anon; select public.product_outcomes()"),
      ),
      /permission denied/,
    );
    assert.equal(await report(owner), null);
    const north = await run(
      owner,
      "select public.create_agency_workspace('North') as result",
    );
    const west = await run(
      foreign,
      "select public.create_agency_workspace('West') as result",
    );
    await db.query(
      "insert into public.agency_memberships(workspace_id,user_id,role) values ($1,$2,'viewer')",
      [north, viewer],
    );
    assert.deepEqual(await report(viewer), empty);
    const lead = await run(
      owner,
      `insert into public.agency_leads(workspace_id,company,domain,service,
      source_kind,source_reference,permission_expires_at)
      values ($1,'Orchid','orchid.example.test','Design','agency_csv','Authorized CSV',now()+interval '1 day')
      returning id as result`,
      [north],
    );
    const mock = await run(
      owner,
      `insert into public.agency_leads(workspace_id,company,domain,service,
      source_kind,source_reference,license_ref,provider_record_id,permission_expires_at)
      values ($1,'Fixture','fixture.example.test','Design','licensed_provider_mock','Fixture','Test permission',
        'mock-id',now()+interval '1 day') returning id as result`,
      [north],
    );
    for (const id of [lead, mock]) {
      await run(
        owner,
        "select public.set_imported_lead_review($1,'qualified')",
        [id],
      );
      for (const channel of ["email", "linkedin"]) {
        const draft = await run(
          owner,
          "select public.create_lead_draft($1,$2,'standard') as result",
          [id, channel],
        );
        await run(owner, "select public.review_lead_draft($1,'approved')", [
          draft,
        ]);
      }
    }
    for (const [index, kind] of [
      "news",
      "news",
      "website",
      "hiring",
    ].entries()) {
      await run(
        owner,
        `insert into public.agency_signals(workspace_id,lead_id,signal_kind,headline,
        evidence_reference,source_kind,source_record_id,permission_reference,permission_expires_at,observed_at,expires_at)
        values ($1,$2,$3,'New project','Source item','agency_observation',$4,'Authorized source',
          now()+interval '1 day',now()-interval '2 days',now()+interval '1 day')`,
        [north, lead, kind, "item-" + index],
      );
    }
    await db.query(
      "update public.agency_signals set expires_at=now()-interval '1 day' where signal_kind='hiring'",
    );
    await run(owner, "select public.create_deal_from_lead($1)", [lead]);
    await run(owner, "select public.create_deal_from_lead($1)", [lead]);
    await run(
      owner,
      "update public.agency_deals set stage='won' where lead_id=$1",
      [lead],
    );
    const expected = {
      ...empty,
      imported: 1,
      qualified: 1,
      approved: 1,
      crm: 1,
      won: 1,
      signals: ["news", "website"].map((kind) => ({
        kind,
        leads: 1,
        qualified: 1,
        won: 1,
      })),
    };
    assert.deepEqual(await report(viewer), expected);
    assert.deepEqual(await report(owner), expected);
    assert.deepEqual(await report(foreign), empty);
    await run(owner, "select public.create_lead_draft($1,'email','concise')", [
      lead,
    ]);
    assert.equal((await report(viewer)).approved, 1);
    await db.query(
      "update public.agency_memberships set active=false where user_id=$1",
      [owner],
    );
    assert.equal(await report(owner), null);
    assert.equal((await report(viewer)).approved, 0);
    await db.query(
      "update public.agency_memberships set active=true where user_id=$1",
      [owner],
    );
    assert.equal((await report(owner)).approved, 0);
    await run(owner, "select public.set_imported_lead_review($1,'archived')", [
      lead,
    ]);
    const archived = await report(owner);
    assert.equal(archived.qualified, 0);
    assert.equal(archived.archived, 1);
    assert.equal(archived.won, 1);
    await db.query(
      "insert into public.agency_memberships(workspace_id,user_id,role) values ($1,$2,'viewer')",
      [west, viewer],
    );
    assert.equal(await report(viewer), null);
    await db.query(
      "update public.agency_leads set permission_expires_at=now()-interval '1 day' where id=$1",
      [lead],
    );
    assert.deepEqual(await report(owner), empty);
  } finally {
    await db.close();
  }
});
