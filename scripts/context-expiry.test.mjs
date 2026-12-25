import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const migration = "20261225133000_context_expiry.sql";
const [north, south, editor] = [1, 2, 3].map(n => `62000000-0000-4000-8000-00000000000${n}`);

test("profile and ICP revisions permanently invalidate proposals and cancel pending offline mail only in that workspace", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    const directory = new URL("../supabase/migrations/", import.meta.url);
    const apply = async name => db.exec(await readFile(new URL(name, directory), "utf8"));
    for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql") && n < migration).sort())
      await apply(name);
    await db.query("insert into auth.users values ($1),($2),($3)", [north, south, editor]);
    const first = (actor, sql, args = []) => db.transaction(async tx => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
      return (await tx.query(sql, args)).rows[0];
    });
    const { id: workspace } = await first(north, "select public.create_agency_workspace('North') as id");
    const { id: other } = await first(south, "select public.create_agency_workspace('South') as id");
    await db.query("insert into public.agency_memberships(workspace_id,user_id,role) values ($1,$2,'editor')", [workspace, editor]);
    const lead = async (actor, target, name) => {
      const { id } = await first(actor, `insert into public.agency_leads
        (workspace_id,company,domain,service,contact_email,source_kind,source_reference,license_ref,provider_record_id,permission_expires_at)
        values ($1,$2,$3,'Design',$4,'licensed_provider_mock','Synthetic fixture','Mock licence',$2,now()+interval '7 days')
        returning id`, [target, name, `${name}.example.test`, `buyer@${name}.example.test`]);
      await first(actor, "update public.agency_leads set verification_status='valid' where id=$1", [id]);
      await first(actor, "select public.set_imported_lead_review($1,'qualified')", [id]);
      return id;
    };
    const proposal = async (actor, id, channel = "email") =>
      (await first(actor, "select public.create_lead_draft($1,$2,'standard') as id", [id, channel])).id;
    const decide = (actor, id, decision = "approved") =>
      first(actor, "select public.review_lead_draft($1,$2)", [id, decision]);
    const read = (actor, id) => first(actor, "select * from public.agency_current_drafts where id=$1", [id]);
    const buyer = await lead(north, workspace, "alpha");
    const historical = await proposal(north, buyer);
    await decide(north, historical);
    assert.equal((await read(north, historical)).review_is_current, true);
    await apply(migration);
    const previous = await read(north, historical);
    assert.equal(previous.review_decision, "approved");
    assert.equal(previous.review_is_current, false);
    assert.equal(previous.context_is_current, false);
    await assert.rejects(decide(north, historical), /fresh content review/);

    const otherVersion = await proposal(south, await lead(south, other, "beta"));
    await decide(south, otherVersion);
    assert.equal(await read(north, otherVersion), undefined);
    await assert.rejects(first(north, "select nudge_private.rotate_draft_context($1)", [other]), /permission denied/);
    await assert.rejects(first(north, "update public.agency_workspaces set draft_context_id=gen_random_uuid()"), /permission denied/);
    await assert.rejects(first(north, "update public.agency_draft_versions set draft_context_id=gen_random_uuid()"), /permission denied/);

    await first(north, "select public.configure_offline_mail_schedule($1,'UTC','00:00','24:00',5,false)", [workspace]);
    const schedule = async (id, delay) => {
      const version = await proposal(editor, id);
      await decide(north, version);
      const v = await read(north, version);
      const { approval } = await first(north, `select public.approve_offline_sequence_draft(
        $1,'owner@studio.example.test',$2,$3,$4) as approval`, [version, v.recipient_email, v.subject, v.body]);
      if (!delay) return { version, approval };
      const { step } = await first(editor, "select public.schedule_offline_sequence_step($1,now()+$2::interval) as step", [approval, delay]);
      return { version, approval, step };
    };
    const queued = await schedule(buyer, "1 hour");
    const waiting = await schedule(await lead(north, workspace, "gamma"), "2 days");
    const unscheduled = await schedule(await lead(north, workspace, "delta"));
    const pending = await proposal(editor, buyer, "linkedin");
    await db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [north]);
      const { rows } = await tx.query("select nudge_private.run_offline_sequence_at($1,now()+interval '2 hours') as n", [workspace]);
      assert.equal(rows[0].n, 1);
    });

    const update = services => first(editor, "update public.agency_profiles set services=$1 where workspace_id=$2", [services, workspace]);
    await update("");
    assert.equal((await read(north, queued.version)).review_is_current, true);
    await update("Search optimization");
    await update("");
    assert.equal((await read(north, queued.version)).review_is_current, false);
    assert.equal((await read(north, pending)).context_is_current, false);
    await assert.rejects(decide(north, pending), /Business context changed/);
    await assert.rejects(decide(north, pending, "rejected"), /Business context changed/);
    await assert.rejects(decide(north, queued.version), /fresh content review/);
    assert.deepEqual(await first(north, "select state,terminal_reason from public.agency_mail_delivery_jobs where step_id=$1", [queued.step]),
      { state: "cancelled", terminal_reason: "stale" });
    assert.deepEqual(await first(north, "select state,cancel_reason from public.agency_mail_sequence_steps where id=$1", [waiting.step]),
      { state: "cancelled", cancel_reason: "stale" });
    await assert.rejects(first(north, "select public.schedule_offline_sequence_step($1,now()+interval '1 hour')", [unscheduled.approval]), /Sequence approval unavailable/);

    const fresh = await proposal(editor, buyer);
    await decide(north, fresh);
    assert.equal((await read(north, fresh)).review_is_current, true);
    await first(editor, `insert into public.agency_icps(workspace_id,name,sample_size,source_evidence)
      values ($1,'Design',3,'{"version":1,"dimensions":{"industries":[],"regions":[],"services":[],"size_bands":[]}}')`, [workspace]);
    assert.equal((await read(north, fresh)).review_is_current, false);
    const revised = await proposal(editor, buyer);
    await decide(north, revised);
    await first(editor, "update public.agency_icps set sample_size=3 where workspace_id=$1", [workspace]);
    assert.equal((await read(north, revised)).review_is_current, true);
    await first(editor, "update public.agency_icps set sample_size=4 where workspace_id=$1", [workspace]);
    assert.equal((await read(north, revised)).review_is_current, false);
    assert.equal((await read(south, otherVersion)).review_is_current, true);
  } finally {
    await db.close();
  }
});
