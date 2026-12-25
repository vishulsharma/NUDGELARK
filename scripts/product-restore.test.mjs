import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const [north, west, revoked] = [1, 2, 3].map(
  (n) => `50000000-0000-4000-8000-00000000000${n}`,
);

function asUser(db, actor, sql, parameters = []) {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      actor,
    ]);
    return (await tx.query(sql, parameters)).rows;
  });
}

test("in-memory product restore preserves two tenants, revoked access and profile policies", async () => {
  // This exercises PGlite physical recovery only. The snapshot never leaves memory.
  const original = new PGlite();
  let snapshot;
  const workspaces = [];
  try {
    await original.exec(`
      create role authenticated nologin;
      create role anon nologin;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;`);
    const migrations = new URL("../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(migrations))
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      await original.exec(await readFile(new URL(file, migrations), "utf8"));
    }
    await original.query("insert into auth.users values ($1),($2),($3)", [
      north,
      west,
      revoked,
    ]);
    for (const [actor, name, service] of [
      [north, "Test North", "Website"],
      [west, "Test West", "SEO"],
    ]) {
      const [{ id }] = await asUser(
        original,
        actor,
        "select public.create_agency_workspace($1) as id",
        [name],
      );
      workspaces.push(id);
      assert.deepEqual(
        await asUser(
          original,
          actor,
          "update public.agency_profiles set services=$1 where workspace_id=$2 returning services",
          [service, id],
        ),
        [{ services: service }],
      );
    }
    await original.query(
      `insert into public.agency_memberships(workspace_id,user_id,role)
      values ($1,$2,'editor')`,
      [workspaces[0], revoked],
    );
    await original.query(
      "update public.agency_memberships set active=false where user_id=$1",
      [revoked],
    );
    snapshot = await original.dumpDataDir();
    assert.ok(snapshot.size > 0);
    await asUser(
      original,
      north,
      "update public.agency_profiles set services='Changed after backup'",
    );
  } finally {
    await original.close();
  }

  const restored = new PGlite({ loadDataDir: snapshot });
  try {
    const [a, b] = workspaces;
    const profile = "select workspace_id, services from public.agency_profiles";
    const write =
      "update public.agency_profiles set services='Updated' where workspace_id=$1 returning workspace_id";
    assert.deepEqual(await asUser(restored, north, profile), [
      { workspace_id: a, services: "Website" },
    ]);
    assert.deepEqual(await asUser(restored, west, profile), [
      { workspace_id: b, services: "SEO" },
    ]);
    assert.deepEqual(await asUser(restored, revoked, profile), []);
    assert.deepEqual(await asUser(restored, revoked, write, [a]), []);
    assert.deepEqual(await asUser(restored, north, write, [b]), []);
    assert.deepEqual(await asUser(restored, west, write, [a]), []);
    await assert.rejects(
      restored.transaction((tx) =>
        tx.exec("set local role anon; select * from public.agency_profiles"),
      ),
      /permission denied/,
    );
    assert.deepEqual(await asUser(restored, north, write, [a]), [
      { workspace_id: a },
    ]);
    assert.deepEqual(await asUser(restored, north, profile), [
      { workspace_id: a, services: "Updated" },
    ]);
    assert.deepEqual(await asUser(restored, west, profile), [
      { workspace_id: b, services: "SEO" },
    ]);
  } finally {
    await restored.close();
  }
});
