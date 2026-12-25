import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { qualifyLead } from "../server/lead-qualification-core.ts";

test("approved UTC-month AI allowance is durable, tenant scoped and fail-closed", async () => {
  const db = new PGlite();
  const users = [1,2,3,4].map((n) => `70000000-0000-4000-8000-00000000000${n}`);
  const [owner, other, editor, viewer] = users;
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    for (const migration of (await readdir(new URL("../supabase/migrations/", import.meta.url)))
      .filter((name) => name.endsWith(".sql")).sort())
      await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url),"utf8"));
    await db.query("insert into auth.users values ($1),($2),($3),($4)", users);
    const asUser = (id, sql, params = [], zone = "UTC") => db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('TimeZone',$2,true)", [id,zone]);
      return tx.query(sql, params);
    });
    const one = async (id,sql,params=[],zone="UTC") => (await asUser(id,sql,params,zone)).rows[0];
    const north = (await one(owner,"select public.create_agency_workspace('North') id")).id;
    const west = (await one(other,"select public.create_agency_workspace('West') id")).id;
    await db.query("insert into public.agency_memberships values ($1,$2,'editor',true),($1,$3,'viewer',true)",[north,editor,viewer]);
    const reserve = async (actor,workspace,cost,zone) =>
      (await one(actor,"select public.reserve_ai_budget($1,$2) as reserved",[workspace,cost],zone)).reserved;
    assert.equal(await reserve(owner,north,20),false); // no allowance approved; no default
    await db.query(`insert into nudge_private.ai_monthly_allowances(workspace_id,month_start,cap_microusd)
      values ($1,date_trunc('month',timezone('UTC',now()))::date,40),
      ($2,date_trunc('month',timezone('UTC',now()))::date,10),
      ($1,(date_trunc('month',timezone('UTC',now()))-interval '1 month')::date,1000),
      ($1,(date_trunc('month',timezone('UTC',now()))+interval '1 month')::date,1000)`,[north,west]);
    for (const cost of [0,-1,null,"9007199254740992"]) assert.equal(await reserve(owner,north,cost),false);
    assert.equal(await reserve("",north,1),false);
    assert.equal(await reserve(viewer,north,1),false);
    assert.equal(await reserve(other,north,1),false);
    assert.equal(await reserve(owner,west,1),false);
    await assert.rejects(asUser(owner,"select * from nudge_private.ai_monthly_allowances"));
    await assert.rejects(asUser(editor,"update nudge_private.ai_monthly_allowances set cap_microusd=999"));
    await assert.rejects(asUser(owner,"insert into nudge_private.ai_monthly_allowances(workspace_id,month_start,cap_microusd) values($1,'2030-01-01',100)",[north]));
    await assert.rejects(asUser(owner,"delete from nudge_private.ai_budget_reservations"));
    await assert.rejects(db.transaction(async (tx) => {
      await tx.exec("set local role anon");
      await tx.query("select public.reserve_ai_budget($1,$2)",[north,1]);
    }));
    const results = await Promise.all([
      reserve(owner,north,20,"Pacific/Kiritimati"), reserve(editor,north,20,"America/Los_Angeles"),
      reserve(owner,north,20),
    ]);
    assert.equal(results.filter(Boolean).length,2);
    assert.equal(await reserve(owner,north,1),false);
    assert.equal(await reserve(other,west,10),true);
    assert.equal(await reserve(other,west,1),false);
    const audit = (await db.query(`select workspace_id,month_start::text,reserved_microusd::int,actor_id
      from nudge_private.ai_budget_reservations`)).rows;
    assert.equal(audit.length,3);
    assert.equal(audit.filter(r=>r.workspace_id===north).reduce((sum,r)=>sum+r.reserved_microusd,0),40);
    assert.equal(audit.filter(r=>r.workspace_id===west).reduce((sum,r)=>sum+r.reserved_microusd,0),10);
    assert.ok(audit.filter(r=>r.workspace_id===north).every(r=>[owner,editor].includes(r.actor_id)));
    assert.equal(new Set(audit.map(r=>r.month_start)).size,1);
    const balances = (await db.query(`select reserved_microusd::int from nudge_private.ai_monthly_allowances
      where workspace_id=$1 order by month_start`,[north])).rows;
    assert.deepEqual(balances.map(r=>r.reserved_microusd),[0,40,0]);

    // Raise only the approved cap (a database operator action), then prove
    // revocation blocks even though the workspace has budget left.
    await db.query(`update nudge_private.ai_monthly_allowances set cap_microusd=50
      where workspace_id=$1 and month_start=date_trunc('month',timezone('UTC',now()))::date`,[north]);
    await db.query("update public.agency_memberships set active=false where workspace_id=$1 and user_id=$2",[north,editor]);
    assert.equal(await reserve(editor,north,10),false);
    assert.equal(await reserve(owner,north,10),true);
    assert.equal(await reserve(owner,north,1),false);

    // A provider failure does not undo a committed reservation. Qualify
    // using an injected offline adapter; no external API or spend occurs.
    await db.query(`update nudge_private.ai_monthly_allowances set cap_microusd=70
      where workspace_id=$1 and month_start=date_trunc('month',timezone('UTC',now()))::date`,[north]);
    const asOf = Date.now();
    const qualification = {
      workspace_id:north,
      profile:{workspace_id:north,services:"Design"},
      icp:{workspace_id:north,services:"Design",industries:null,regions:null,size_bands:null,sample_size:3},
      lead:{workspace_id:north,id:"fixture",company:"Example",domain:"example.test",
        service:"Design",brief:null,mock:false,verification_status:"unknown",
        permission_expires_at:new Date(asOf+86400000).toISOString(),source_reference:"Test fixture"},
      signals:[],asOf,
    };
    let calls = 0;
    const options = {
      enabled:true,maximumCostMicrousd:20,
      reserveBudget:({workspace_id,maximum_cost_microusd})=>reserve(owner,workspace_id,maximum_cost_microusd),
      adapter:async()=>{calls++;throw Error("Offline injected error");},
    };
    const failed = await qualifyLead(qualification,options);
    assert.equal(failed.ai.state,"unavailable");
    assert.equal(failed.baseline.score,70);
    const denied = await qualifyLead(qualification,options);
    assert.equal(denied.ai.state,"budget_blocked");
    assert.equal(denied.baseline.score,70);
    assert.equal(calls,1);
    const finalBalance = (await db.query(`select reserved_microusd::int from nudge_private.ai_monthly_allowances
      where workspace_id=$1 and month_start=date_trunc('month',timezone('UTC',now()))::date`,[north])).rows[0];
    assert.equal(finalBalance.reserved_microusd,70);
  } finally {
    await db.close();
  }
});
