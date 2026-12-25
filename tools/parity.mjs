import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { first, query, transaction, openDatabase } from "../server/db.mjs";
import { migrate } from "../server/migrate.mjs";
import {
  saveRoutine,
  startPractice,
  finishPractice,
  history,
  bookmark,
  sample,
} from "../server/records.mjs";
import { createApp } from "../server/app.mjs";
import { smoke } from "./smoke.mjs";
import { budget, clearOld } from "../server/access.mjs";
import { catalog, demoNames } from "../server/catalog.mjs";

export async function check(db) {
  await migrate(db);
  await migrate(db);
  const index = await query(
    db,
    "SELECT column_name AS col FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='practices' AND index_name='weekly_history' ORDER BY seq_in_index",
  );
  assert.deepEqual(
    index.map((r) => r.col),
    ["account_id", "local_day", "finished_at", "id"],
  );
  const connections = await Promise.all(
    Array.from({ length: 8 }, () => first(db, "SELECT CONNECTION_ID() AS id")),
  );
  assert.ok(new Set(connections.map((r) => r.id)).size <= 2);
  const create = async (c) =>
    (
      await query(
        c,
        "INSERT INTO accounts(guest_until) VALUES(UTC_TIMESTAMP()+INTERVAL 45 MINUTE)",
      )
    ).insertId;
  await assert.rejects(
    transaction(db, async (c) => {
      await create(c);
      throw Error("rollback probe");
    }),
    /rollback probe/,
  );
  assert.equal(
    Number((await first(db, "SELECT COUNT(*) n FROM accounts")).n),
    0,
  );
  const expired = await create(db);
  await query(
    db,
    "UPDATE accounts SET guest_until=UTC_TIMESTAMP()-INTERVAL 1 SECOND WHERE id=?",
    [expired],
  );
  await clearOld(db);
  assert.equal(
    await first(db, "SELECT id FROM accounts WHERE id=?", [expired]),
    undefined,
  );
  const u = { id: await create(db), zone: "UTC", guest: true };
  await transaction(db, (c) => sample(c, u.id, u.zone));
  await budget(db, "probe", 1, 60);
  await assert.rejects(budget(db, "probe", 1, 60), (e) => e.status === 429);
  const original = {
    title: demoNames[0],
    description: "",
    goal: "Energy",
    cover: 1,
    shared: false,
    steps: catalog[0].steps,
  };
  const { id } = await saveRoutine(db, u, null, original);
  await bookmark(db, u, id, true);
  const { key } = await startPractice(db, u, id);
  const edit = () =>
    saveRoutine(db, u, id, { ...original, revision: 1, title: demoNames[1] });
  const results = await Promise.allSettled([edit(), edit()]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.find((r) => r.status === "rejected").reason.status, 409);
  const finish = () =>
    finishPractice(db, u, key, { seconds: 5, mood: null, note: "" });
  await Promise.all([finish(), finish()]);
  await query(db, "DELETE FROM routines WHERE owner_id=? AND id=?", [u.id, id]);
  const rows = (await history(db, u, 0)).entries.filter((e) => e.id === key);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].routineId, null);
  assert.equal(rows[0].snapshot.title, original.title);
  assert.deepEqual(rows[0].snapshot.steps, original.steps);
  assert.equal(
    await first(db, "SELECT 1 FROM steps WHERE routine_id=?", [id]),
    undefined,
  );
  await query(db, "DELETE FROM accounts WHERE id=?", [u.id]);
  for (const table of ["practices", "bookmarks"])
    assert.equal(
      await first(db, "SELECT 1 FROM " + table + " WHERE account_id=?", [u.id]),
      undefined,
    );
  await assert.rejects(
    query(db, "INSERT INTO bookmarks(account_id,routine_id) VALUES(?,1)", [
      u.id,
    ]),
    (e) => e.errno === 1452,
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let db;
  try {
    const env = process.env;
    assert.match(env.DB_NAME || "", /^wt_lab_[a-z0-9_]+$/);
    assert.match(env.DB_HOST || "", /\.tidbcloud\.com$/i);
    db = openDatabase({ ...env, VERCEL: "1", DB_POOL: "2" });
    assert.match((await first(db, "SELECT VERSION() AS v")).v, /tidb/i);
    assert.equal(
      Number(
        (
          await first(
            db,
            "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE()",
          )
        ).n,
      ),
      0,
    );
    await check(db);
    const origin = "http://127.0.0.1:4198";
    const server = createApp(db, { ORIGIN: origin, DEMO_ONLY: "1" }).listen(
      4198,
      "127.0.0.1",
    );
    try {
      await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
      });
      await smoke(origin);
      assert.equal(
        Number((await first(db, "SELECT COUNT(*) n FROM accounts")).n),
        0,
      );
    } finally {
      server.close();
    }

    console.log("TiDB parity passed. Retire the disposable schema.");
  } catch (e) {
    console.error(
      "Parity blocked or failed",
      e.code || e.name,
      "Review the dedicated test schema before retrying.",
    );
    process.exitCode = 1;
  } finally {
    await db?.end();
  }
}
