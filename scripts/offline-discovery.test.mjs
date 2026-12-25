import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("offline discovery scans, retries and hands off evidence within one authorized workspace", async () => {
  const db = new PGlite();
  const [northOwner, southOwner, viewer, editor] = [1, 2, 3, 4].map(
    n => "61000000-0000-4000-8000-00000000000" + n,
  );
  try {
    await db.exec(`
      create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
    `);
    const migrations = new URL("../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
      await db.exec(await readFile(new URL(file, migrations), "utf8"));
    }
    await db.query("insert into auth.users values ($1),($2),($3),($4)", [northOwner, southOwner, viewer, editor]);
    const asUser = (actor, sql, args = []) => db.transaction(async tx => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
      return (await tx.query(sql, args)).rows;
    });
    const north = (await asUser(northOwner, "select public.create_agency_workspace('North Discovery') as id"))[0].id;
    const south = (await asUser(southOwner, "select public.create_agency_workspace('South Discovery') as id"))[0].id;
    await db.query("insert into public.agency_memberships values ($1,$2,'viewer',true),($1,$3,'editor',true)", [north, viewer, editor]);
    const save = (actor, service, days) => asUser(actor, "select public.save_offline_discovery_brief($1,$2)", [service, days]);
    const scan = async actor => (await asUser(actor, "select public.run_due_offline_discovery() as ran"))[0].ran;
    const accept = async (actor, id) => (await asUser(actor, "select public.accept_offline_discovery($1) as id", [id]))[0].id;
    const read = actor => asUser(actor, "select * from public.agency_discovery_shortlist order by company");

    assert.equal(await scan(northOwner), false);
    await assert.rejects(save(viewer, "Website redesign", 7), { code: "42501" });
    await assert.rejects(save(editor, "unsupported", 7), { code: "23514" });
    await save(editor, "Website redesign", 7);
    assert.equal(await scan(editor), true);
    assert.equal(await scan(northOwner), false);
    const [orchid, willow] = await read(editor);
    assert.deepEqual((await read(viewer)).map(row => row.company), ["Orchid Studio", "Willow Systems"]);
    assert.deepEqual(await read(southOwner), []);
    await assert.rejects(accept(southOwner, orchid.id), /unavailable/);
    await assert.rejects(accept(viewer, orchid.id), { code: "42501" });
    await assert.rejects(asUser(editor, "update public.agency_discovery_shortlist set headline='changed'"), { code: "42501" });
    assert.deepEqual(await asUser(editor, "select id from public.agency_leads"), []);

    const accepted = [await accept(editor, orchid.id), await accept(northOwner, orchid.id)];
    assert.equal(accepted[0], accepted[1]);
    const [lead] = await asUser(editor, "select id, mock, verification_status, contact_email, source_reference from public.agency_leads");
    assert.deepEqual(lead, {
      id: accepted[0], mock: true, verification_status: "unknown",
      contact_email: null, source_reference: orchid.evidence_reference,
    });
    assert.deepEqual(await asUser(editor, "select lead_id, mock, evidence_reference from public.agency_signals"), [{
      lead_id: lead.id, mock: true, evidence_reference: orchid.evidence_reference,
    }]);
    assert.deepEqual(await asUser(southOwner, "select id from public.agency_signals"), []);

    await db.query("update public.agency_discovery_briefs set next_scan_at=now() where workspace_id=$1", [north]);
    await asUser(editor, "select public.set_offline_discovery_enabled(false)");
    assert.equal(await scan(editor), false);
    await asUser(editor, "select public.set_offline_discovery_enabled(true)");
    assert.equal(await scan(editor), true);
    assert.deepEqual((await read(editor)).map(row => [row.id, row.expires_at]), [[orchid.id, orchid.expires_at], [willow.id, willow.expires_at]]);

    await db.query("update public.agency_discovery_shortlist set expires_at=now()-interval '1 second' where id=$1", [willow.id]);
    await assert.rejects(accept(editor, willow.id), /unavailable/);
    await save(editor, "Search optimization", 1);
    await assert.rejects(accept(editor, orchid.id), /unavailable/);
    assert.equal(await scan(editor), true);
    const [larch] = (await read(editor)).filter(row => row.brief_revision === 2);
    assert.equal(larch.company, "Larch Software");
    await db.query("update public.agency_memberships set active=false where workspace_id=$1 and user_id=$2", [north, editor]);
    await assert.rejects(scan(editor), { code: "42501" });
    await assert.rejects(accept(editor, larch.id), { code: "42501" });
    await save(southOwner, "Search optimization", 7);
    assert.equal(await scan(southOwner), true);
    assert.equal((await read(southOwner)).length, 1);
    assert.equal((await read(southOwner))[0].workspace_id, south);
  } finally {
    await db.close();
  }
});
