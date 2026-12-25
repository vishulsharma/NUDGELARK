import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const north = "20000000-0000-4000-8000-000000000011";
const west = "20000000-0000-4000-8000-000000000012";
const viewer = "20000000-0000-4000-8000-000000000013";
const editor = "20000000-0000-4000-8000-000000000014";

test("product workspace creation, isolation, and read-only membership", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated nologin;
      create role anon nologin;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;`);
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261223171755_product_foundation.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261223171920_restrict_workspace_rpc.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261223174817_opportunity_intake.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261223181910_product_audit.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261224045849_profile_timestamp.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261224050010_preserve_opportunities_on_member_deletion.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261224051038_relevance_feedback.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261224051248_relevance_constraint_total.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261224172727_account_workspace_presence.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261225052025_agency_sources.sql", import.meta.url),
      "utf8",
    ));
    await db.exec(await readFile(
      new URL("../supabase/migrations/20261225053600_crm_handoff.sql", import.meta.url),
      "utf8",
    ));
    await db.query("insert into auth.users values ($1),($2),($3),($4)", [north, west, viewer, editor]);
    const asUser = (user, work) => db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
      return work(tx);
    });
    const createdNorth = await asUser(north, async (tx) =>
      (await tx.query("select public.create_agency_workspace('North') as id")).rows[0].id,
    );
    const createdWest = await asUser(west, async (tx) =>
      (await tx.query("select public.create_agency_workspace('West') as id")).rows[0].id,
    );
    assert.notEqual(createdNorth, createdWest);
    assert.equal((await asUser(north, (tx) => tx.query(
      "select public.account_has_workspace() as has_workspace",
    ))).rows[0].has_workspace, true);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select public.account_has_workspace() as has_workspace",
    ))).rows[0].has_workspace, false);
    await assert.rejects(db.transaction(async (tx) => {
      await tx.exec("set local role anon");
      await tx.query("select public.account_has_workspace()");
    }));
    await assert.rejects(db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [north]);
      await tx.query(`insert into public.agency_opportunities
        (workspace_id,company,title,service,brief,source_reference,permission_basis,rated_at)
        values ($1,'Invalid Agency','Malformed rating','Web design',
          'A malformed record must fail the rating constraint.',
          'Direct request','direct_request',now())`, [createdNorth]);
    }), (error) => error.code === "23514" &&
      error.constraint === "agency_opportunities_relevance_check");
    assert.deepEqual((await asUser(north, (tx) => tx.query(
      "select action from public.agency_audit_events order by id",
    ))).rows.map((row) => row.action), ["workspace.created"]);
    const lead = (await asUser(north, (tx) => tx.query(
      `insert into public.agency_opportunities
       (workspace_id,company,title,service,brief,source_reference,permission_basis)
       values ($1,'Mango & Co.','Store redesign','Shopify',
       'We need to improve our storefront checkout.',
       'Brief received directly','direct_request') returning id`,
      [createdNorth],
    ))).rows[0].id;
    assert.equal((await asUser(north, (tx) => tx.query(
      "select status from public.agency_opportunities where id=$1", [lead],
    ))).rows[0].status, "new");
    assert.equal((await asUser(north, (tx) => tx.query(
      "select relevance from public.agency_opportunities where id=$1", [lead],
    ))).rows[0].relevance, null);
    assert.equal((await asUser(west, (tx) => tx.query(
      "select * from public.agency_opportunities where id=$1", [lead],
    ))).rows.length, 0);
    assert.equal((await asUser(west, (tx) => tx.query(
      "update public.agency_opportunities set status='qualified' where id=$1", [lead],
    ))).affectedRows, 0);
    assert.equal((await asUser(west, (tx) => tx.query(
      "update public.agency_opportunities set relevance='relevant' where id=$1", [lead],
    ))).affectedRows, 0);
    await assert.rejects(asUser(west, (tx) => tx.query(
      `insert into public.agency_opportunities
       (workspace_id,company,title,service,brief,source_reference,permission_basis)
       values ($1,'Mango & Co.','Store redesign','Shopify',
       'We need to improve our storefront checkout.',
       'Brief received directly','direct_request')`, [createdNorth],
    )));
    await asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set status='reviewing' where id=$1", [lead],
    ));
    assert.equal((await asUser(north, (tx) => tx.query(
      "select status from public.agency_opportunities where id=$1", [lead],
    ))).rows[0].status, "reviewing");
    assert.deepEqual((await asUser(north, (tx) => tx.query(
      "select action, previous_status, next_status from public.agency_audit_events order by id",
    ))).rows.map((row) => [row.action, row.previous_status, row.next_status]), [
      ["workspace.created", null, null],
      ["opportunity.created", null, "new"],
      ["opportunity.reviewed", "new", "reviewing"],
    ]);
    await assert.rejects(asUser(north, (tx) =>
      tx.query("select public.create_agency_workspace('Second')")));
    await db.query(
      "update public.agency_profiles set updated_at='2000-01-01' where workspace_id=$1",
      [createdNorth],
    );
    assert.equal((await asUser(north, (tx) => tx.query(
      `update public.agency_profiles
       set services='Shopify', target_customers='Retailers', minimum_budget_inr=100000
       where workspace_id=$1 returning workspace_id`,
      [createdNorth],
    ))).rows.length, 1);
    const updatedProfile = (await asUser(north, (tx) => tx.query(
      "select services, target_customers, minimum_budget_inr, updated_at from public.agency_profiles where workspace_id=$1",
      [createdNorth],
    ))).rows[0];
    assert.equal(updatedProfile.services, "Shopify");
    assert.equal(updatedProfile.target_customers, "Retailers");
    assert.equal(updatedProfile.minimum_budget_inr, 100000);
    assert.ok(new Date(updatedProfile.updated_at) > new Date("2000-01-01"));
    await asUser(north, (tx) => tx.query(
      "update public.agency_profiles set services='Shopify' where workspace_id=$1",
      [createdNorth],
    ));
    assert.equal(new Date((await asUser(north, (tx) => tx.query(
      "select updated_at from public.agency_profiles where workspace_id=$1",
      [createdNorth],
    ))).rows[0].updated_at).getTime(), new Date(updatedProfile.updated_at).getTime());
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_profiles set updated_at=now() where workspace_id=$1",
      [createdNorth],
    )));
    assert.equal((await asUser(north, (tx) => tx.query(
      "select count(*)::int as count from public.agency_audit_events where action='profile.updated'",
    ))).rows[0].count, 1);
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set relevance='not_relevant' where id=$1", [lead],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set relevance='not_relevant',rejection_reason='unlisted' where id=$1", [lead],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set relevance='relevant',rejection_reason='other' where id=$1", [lead],
    )));
    await asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set relevance='not_relevant',rejection_reason='budget_mismatch' where id=$1", [lead],
    ));
    const firstRating = (await asUser(north, (tx) => tx.query(
      "select relevance,rejection_reason,rated_by,rated_at from public.agency_opportunities where id=$1", [lead],
    ))).rows[0];
    assert.equal(firstRating.relevance, "not_relevant");
    assert.equal(firstRating.rejection_reason, "budget_mismatch");
    assert.equal(firstRating.rated_by, north);
    assert.ok(firstRating.rated_at);
    await asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set relevance='not_relevant',rejection_reason='budget_mismatch' where id=$1", [lead],
    ));
    assert.equal(new Date((await asUser(north, (tx) => tx.query(
      "select rated_at from public.agency_opportunities where id=$1", [lead],
    ))).rows[0].rated_at).getTime(), new Date(firstRating.rated_at).getTime());
    assert.equal((await asUser(north, (tx) => tx.query(
      "select count(*)::int as count from public.agency_audit_events where action='opportunity.rated'",
    ))).rows[0].count, 1);
    await asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set relevance='relevant',rejection_reason=null where id=$1", [lead],
    ));
    assert.deepEqual((await asUser(north, (tx) => tx.query(
      "select previous_relevance,next_relevance,previous_rejection_reason,next_rejection_reason from public.agency_audit_events where action='opportunity.rated' order by id",
    ))).rows.map((row) => [row.previous_relevance, row.next_relevance, row.previous_rejection_reason, row.next_rejection_reason]), [
      [null, "not_relevant", null, "budget_mismatch"],
      ["not_relevant", "relevant", "budget_mismatch", null],
    ]);
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set relevance=null where id=$1", [lead],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set rated_at=now() where id=$1", [lead],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set rated_by=$2 where id=$1", [lead, west],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "insert into public.agency_audit_events(workspace_id,actor_id,action,resource_id) values ($1,$2,'profile.updated',$1)",
      [createdNorth, north],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "delete from public.agency_audit_events where workspace_id=$1", [createdNorth],
    )));
    assert.equal((await asUser(west, (tx) => tx.query(
      "select count(*)::int as count from public.agency_audit_events",
    ))).rows[0].count, 1);
    await assert.rejects(asUser(north, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1)", [lead],
    )));
    await asUser(north, (tx) => tx.query(
      "update public.agency_opportunities set status='qualified' where id=$1", [lead],
    ));
    const dealId = (await asUser(north, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1) as id", [lead],
    ))).rows[0].id;
    assert.equal((await asUser(north, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1) as id", [lead],
    ))).rows[0].id, dealId);
    assert.deepEqual((await asUser(north, (tx) => tx.query(
      "select opportunity_id,stage from public.agency_deals where id=$1", [dealId],
    ))).rows[0], { opportunity_id: lead, stage: 'qualified' });
    assert.equal((await asUser(west, (tx) => tx.query(
      "select * from public.agency_deals where id=$1", [dealId],
    ))).rows.length, 0);
    await assert.rejects(asUser(west, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1)", [lead],
    )));
    assert.equal((await asUser(west, (tx) => tx.query(
      "update public.agency_deals set stage='won' where id=$1", [dealId],
    ))).affectedRows, 0);
    await assert.rejects(asUser(north, (tx) => tx.query(
      "insert into public.agency_deals(workspace_id,opportunity_id) values ($1,$2)",
      [createdNorth, lead],
    )));
    await asUser(north, (tx) => tx.query(
      "update public.agency_deals set stage='proposal' where id=$1", [dealId],
    ));
    assert.equal((await asUser(north, (tx) => tx.query(
      "select stage from public.agency_deals where id=$1", [dealId],
    ))).rows[0].stage, 'proposal');
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_deals set stage='invalid' where id=$1", [dealId],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_deals set workspace_id=$2 where id=$1", [dealId, createdWest],
    )));
    assert.deepEqual((await asUser(north, (tx) => tx.query(
      "select action,previous_status,next_status from public.agency_audit_events where action like 'deal.%' order by id",
    ))).rows.map((row) => [row.action, row.previous_status, row.next_status]), [
      ['deal.created', null, 'qualified'],
      ['deal.stage_changed', 'qualified', 'proposal'],
    ]);
    const sourceId = (await asUser(north, (tx) => tx.query(
      `insert into public.agency_sources
       (workspace_id,kind,label,permission_basis,permission_evidence,permission_expires_at)
       values ($1,'agency_inbound','Agency inbox','direct_request',
         'Buyer sent the brief directly to this agency',now() + interval '1 day')
       returning id`, [createdNorth],
    ))).rows[0].id;
    assert.equal((await asUser(west, (tx) => tx.query(
      "select * from public.agency_sources where id=$1", [sourceId],
    ))).rows.length, 0);
    assert.equal((await asUser(west, (tx) => tx.query(
      "update public.agency_sources set enabled=true where id=$1", [sourceId],
    ))).affectedRows, 0);
    await assert.rejects(asUser(west, (tx) => tx.query(
      `insert into public.agency_sources
       (workspace_id,kind,label,permission_basis,permission_evidence,permission_expires_at)
       values ($1,'agency_inbound','Other inbox','direct_request',
         'Other agency direct request evidence',now() + interval '1 day')`,
      [createdNorth],
    )));
    const importSql = `insert into public.agency_opportunities
      (workspace_id,company,title,service,brief,source_reference,permission_basis,
       source_id,external_item_id)
      values ($1,'Oak Market','Checkout rebuild','Shopify',
        'We need a checkout rebuild before the next sale.',
        'Inbound message ID 101',$4,$2,$3) returning id,imported_at`;
    await assert.rejects(asUser(north, (tx) => tx.query(
      importSql, [createdNorth, sourceId, 'message-101', 'direct_request'],
    )));
    await asUser(north, (tx) => tx.query(
      "update public.agency_sources set enabled=true where id=$1", [sourceId],
    ));
    const imported = (await asUser(north, (tx) => tx.query(
      importSql, [createdNorth, sourceId, 'message-101', 'direct_request'],
    ))).rows[0];
    assert.ok(imported.imported_at);
    await assert.rejects(asUser(north, (tx) => tx.query(
      importSql, [createdNorth, sourceId, 'message-101', 'direct_request'],
    )), (error) => error.code === '23505');
    await assert.rejects(asUser(north, (tx) => tx.query(
      importSql, [createdNorth, sourceId, 'message-102', 'authorized_other'],
    )));
    await assert.rejects(asUser(west, (tx) => tx.query(
      importSql, [createdWest, sourceId, 'message-103', 'direct_request'],
    )));
    await asUser(north, (tx) => tx.query(
      "update public.agency_sources set enabled=false,permission_expires_at=now()-interval '1 hour' where id=$1", [sourceId],
    ));
    await assert.rejects(asUser(north, (tx) => tx.query(
      "update public.agency_sources set enabled=true where id=$1", [sourceId],
    )));
    await assert.rejects(asUser(north, (tx) => tx.query(
      importSql, [createdNorth, sourceId, 'message-104', 'direct_request'],
    )));
    await asUser(north, (tx) => tx.query(
      "update public.agency_sources set enabled=true,permission_expires_at=now()+interval '1 day' where id=$1", [sourceId],
    ));
    assert.equal((await asUser(north, (tx) => tx.query(
      "select count(*)::int as count from public.agency_audit_events where action in ('source.registered','source.updated')",
    ))).rows[0].count, 4);
    assert.equal((await asUser(west, (tx) => tx.query(
      "select * from public.agency_profiles where workspace_id=$1",
      [createdNorth],
    ))).rows.length, 0);
    assert.equal((await asUser(west, (tx) => tx.query(
      "update public.agency_profiles set services='stolen' where workspace_id=$1",
      [createdNorth],
    ))).affectedRows, 0);
    await assert.rejects(asUser(north, (tx) => tx.query(
      "insert into public.agency_memberships values ($1,$2,'owner',true)",
      [createdNorth, viewer],
    )));
    await db.query("insert into public.agency_memberships values ($1,$2,'viewer',true)",
      [createdNorth, viewer]);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_deals where id=$1", [dealId],
    ))).rows.length, 1);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "update public.agency_deals set stage='won' where id=$1", [dealId],
    ))).affectedRows, 0);
    await assert.rejects(asUser(viewer, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1)", [lead],
    )));
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_sources where id=$1", [sourceId],
    ))).rows.length, 1);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "update public.agency_sources set enabled=false where id=$1", [sourceId],
    ))).affectedRows, 0);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select public.account_has_workspace() as has_workspace",
    ))).rows[0].has_workspace, true);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_profiles where workspace_id=$1",
      [createdNorth],
    ))).rows.length, 1);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "update public.agency_profiles set services='stolen' where workspace_id=$1",
      [createdNorth],
    ))).affectedRows, 0);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_opportunities where id=$1", [lead],
    ))).rows.length, 1);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_audit_events where workspace_id=$1", [createdNorth],
    ))).rows.length, 0);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "update public.agency_opportunities set status='archived' where id=$1", [lead],
    ))).affectedRows, 0);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "update public.agency_opportunities set relevance='not_relevant',rejection_reason='other' where id=$1", [lead],
    ))).affectedRows, 0);
    await db.query("update public.agency_memberships set active=false where user_id=$1", [viewer]);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select public.account_has_workspace() as has_workspace",
    ))).rows[0].has_workspace, true);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_profiles where workspace_id=$1",
      [createdNorth],
    ))).rows.length, 0);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_opportunities where id=$1", [lead],
    ))).rows.length, 0);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_sources where id=$1", [sourceId],
    ))).rows.length, 0);
    assert.equal((await asUser(viewer, (tx) => tx.query(
      "select * from public.agency_deals where id=$1", [dealId],
    ))).rows.length, 0);
    await db.query("insert into public.agency_memberships values ($1,$2,'editor',true)",
      [createdNorth, editor]);
    await assert.rejects(asUser(editor, (tx) => tx.query(
      `insert into public.agency_sources
       (workspace_id,kind,label,permission_basis,permission_evidence,permission_expires_at)
       values ($1,'agency_export','Editor export','authorized_other',
         'Permission stated in agency export terms',now() + interval '1 day')`,
      [createdNorth],
    )));
    assert.equal((await asUser(editor, (tx) => tx.query(
      importSql, [createdNorth, sourceId, 'message-105', 'direct_request'],
    ))).rows.length, 1);
    await asUser(editor, (tx) => tx.query(
      "update public.agency_opportunities set status='qualified' where id=$1", [imported.id],
    ));
    const editorDealId = (await asUser(editor, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1) as id", [imported.id],
    ))).rows[0].id;
    assert.equal((await asUser(editor, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1) as id", [imported.id],
    ))).rows[0].id, editorDealId);
    const editorLead = (await asUser(editor, (tx) => tx.query(
      `insert into public.agency_opportunities
       (workspace_id,company,title,service,brief,source_reference,permission_basis)
       values ($1,'Pine Studio','Website refresh','Web design',
       'We need a refreshed website before launch.',
       'Brief received directly','direct_request') returning id`,
      [createdNorth],
    ))).rows[0].id;
    await asUser(editor, (tx) => tx.query(
      "update public.agency_opportunities set relevance='not_relevant',rejection_reason='service_mismatch' where id=$1", [editorLead],
    ));
    await db.query("update public.agency_memberships set active=false where user_id=$1", [editor]);
    assert.equal((await asUser(editor, (tx) => tx.query(
      "select * from public.agency_opportunities where id=$1", [editorLead],
    ))).rows.length, 0);
    assert.equal((await asUser(editor, (tx) => tx.query(
      "update public.agency_opportunities set status='qualified' where id=$1", [editorLead],
    ))).affectedRows, 0);
    assert.equal((await asUser(editor, (tx) => tx.query(
      "update public.agency_opportunities set relevance='relevant',rejection_reason=null where id=$1", [editorLead],
    ))).affectedRows, 0);
    assert.equal((await asUser(editor, (tx) => tx.query(
      "update public.agency_deals set stage='won' where id=$1", [editorDealId],
    ))).affectedRows, 0);
    await assert.rejects(asUser(editor, (tx) => tx.query(
      "select public.create_deal_from_opportunity($1)", [imported.id],
    )));
    await db.query("delete from auth.users where id=$1", [editor]);
    assert.equal((await asUser(north, (tx) => tx.query(
      "select created_by from public.agency_deals where id=$1", [editorDealId],
    ))).rows[0].created_by, null);
    const preserved = (await asUser(north, (tx) => tx.query(
      "select created_by,rated_by,relevance,rejection_reason from public.agency_opportunities where id=$1", [editorLead],
    ))).rows;
    assert.equal(preserved.length, 1);
    assert.equal(preserved[0].created_by, null);
    assert.equal(preserved[0].rated_by, null);
    assert.equal(preserved[0].relevance, "not_relevant");
    assert.equal(preserved[0].rejection_reason, "service_mismatch");
    assert.deepEqual((await asUser(north, (tx) => tx.query(
      `select count(*)::int as reviewed,
        count(*) filter (where relevance='relevant')::int as relevant,
        count(*) filter (where relevance='not_relevant')::int as not_relevant
       from public.agency_opportunities where workspace_id=$1 and relevance is not null`,
      [createdNorth],
    ))).rows[0], { reviewed: 2, relevant: 1, not_relevant: 1 });
    assert.deepEqual((await asUser(west, (tx) => tx.query(
      `select count(*)::int as reviewed from public.agency_opportunities
       where relevance is not null`,
    ))).rows[0], { reviewed: 0 });
    assert.equal((await db.query(
      "select count(*)::int as count from public.agency_memberships where user_id=$1", [editor],
    )).rows[0].count, 0);
  } finally {
    await db.close();
  }
});
