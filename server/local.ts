import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const north = "10000000-0000-4000-8000-000000000001",
  west = "10000000-0000-4000-8000-000000000002";
export const users = {
  north: "20000000-0000-4000-8000-000000000001",
  west: "20000000-0000-4000-8000-000000000002",
  viewer: "20000000-0000-4000-8000-000000000003",
};
export async function openStore(path?: string) {
  const db = new PGlite(path);
  try {
    await db.transaction(async (tx) => {
      if (
        (await tx.query("select 1 from pg_namespace where nspname='nudge'"))
          .rows.length
      )
        return;
      // Emulate only the identity interface supplied by Supabase in hosted environments.
      await tx.exec(`create role authenticated nologin;
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated;`);
      await tx.exec(
        await readFile(
          join(process.cwd(), "supabase/migrations/202612230001_workspace.sql"),
          "utf8",
        ),
      );
      await tx.query("insert into auth.users values ($1),($2),($3)", [
        users.north,
        users.west,
        users.viewer,
      ]);
      await tx.query(
        "insert into nudge.workspaces values ($1,'Studio North'),($2,'Studio West')",
        [north, west],
      );
      await tx.query(
        "insert into nudge.memberships values ($1,$3,'editor',true),($2,$4,'editor',true),($1,$5,'viewer',true)",
        [north, west, users.north, users.west, users.viewer],
      );
    });
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
export async function workspace(
  db: PGlite,
  user: string,
  change?: { action: "save" | "remove"; lead: string },
) {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ]);
    const memberships = await tx.query<{
      id: string;
      name: string;
      permission: string;
    }>(
      "select w.id,w.name,m.permission from nudge.workspaces w join nudge.memberships m on w.id=m.workspace_id where m.user_id=auth.uid() and m.active",
    );
    if (memberships.rows.length !== 1) return null;
    const { id, name, permission } = memberships.rows[0];
    if (change) {
      if (permission !== "editor") return null;
      await tx.query(
        change.action === "save"
          ? "insert into nudge.shortlist values ($1,$2) on conflict do nothing"
          : "delete from nudge.shortlist where workspace_id=$1 and lead_id=$2",
        [id, change.lead],
      );
    }
    const leads = await tx.query<{ lead_id: string }>(
      "select lead_id from nudge.shortlist where workspace_id=$1 order by lead_id",
      [id],
    );
    const history = await tx.query(
      "select action,lead_id,recorded_at from nudge.audit where workspace_id=$1 order by recorded_at desc limit 6",
      [id],
    );
    return {
      name,
      permission,
      ids: leads.rows.map((l) => l.lead_id),
      history: history.rows,
    };
  });
}
