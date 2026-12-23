import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, workspace, users, north } from "../server/local.ts";
test("tenant boundaries, role changes, persistence and audit", async () => {
  const dir = await mkdtemp(join(tmpdir(), "nudgelark-"));
  let db = await openStore(join(dir, "db"));
  try {
    const change = { action: "save", lead: "SIG-001" };
    await workspace(db, users.north, change);
    await workspace(db, users.north, change);
    await db.close();
    db = await openStore(join(dir, "db"));
    assert.deepEqual((await workspace(db, users.north)).ids, [change.lead]);
    assert.equal((await workspace(db, users.viewer)).history.length, 1);
    assert.equal(await workspace(db, users.viewer, change), null);
    assert.deepEqual((await workspace(db, users.west)).ids, []);
    const run = (user, sql) =>
      db.transaction(async (tx) => {
        await tx.exec("set local role authenticated");
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
          user,
        ]);
        return tx.query(sql);
      });
    assert.deepEqual(
      (await run(users.west, "select * from nudge.shortlist")).rows,
      [],
    );
    assert.deepEqual(
      (await run(users.west, "select * from nudge.audit")).rows,
      [],
    );
    assert.equal(
      (await run(users.west, "delete from nudge.shortlist returning *")).rows
        .length,
      0,
    );
    for (const user of [users.west, users.viewer])
      await assert.rejects(
        run(
          user,
          "insert into nudge.shortlist values ('" + north + "','SIG-002')",
        ),
        { code: "42501" },
      );
    await assert.rejects(
      run(users.viewer, "update nudge.memberships set permission='editor'"),
      { code: "42501" },
    );
    await assert.rejects(run(users.north, "delete from nudge.audit"), {
      code: "42501",
    });
    await db.query(
      "update nudge.memberships set active=false where user_id=$1",
      [users.north],
    );
    assert.equal(await workspace(db, users.north), null);
    assert.equal(await workspace(db, users.north, change), null);
    assert.deepEqual(
      (await run(users.north, "select * from nudge.shortlist")).rows,
      [],
    );
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
