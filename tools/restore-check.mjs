// Only creates random, temporary schemas. Never reads an existing application schema.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { openDatabase, query, first, transaction } from "../server/db.mjs";
import { migrate } from "../server/migrate.mjs";
import { createApp } from "../server/app.mjs";
import { once } from "node:events";
const origin = "http://127.0.0.1:4198";
const handle = "fixture" + randomBytes(4).toString("hex"),
  password = randomBytes(20).toString("hex");
const credentials = { handle, password, zone: "UTC" };
async function run(db, work) {
  const server = createApp(db, { ORIGIN: origin, DEMO_ONLY: "0" }).listen(
    4198,
    "127.0.0.1",
  );
  try {
    await once(server, "listening");
    let cookie = "",
      actor = "start";
    const request = async (
      path,
      body,
      method = body ? "POST" : "GET",
      status = 200,
    ) => {
      const r = await fetch(origin + "/api/" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Connection: "close",
          origin,
          cookie,
          "X-WellTune": actor,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(r.status, status, path + " status " + r.status);
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      const data = await r.json();
      if (data.user) actor = String(data.user.id);
      return data;
    };
    await work(request);
  } finally {
    await new Promise((r) => server.close(r));
  }
}
const owner = openDatabase(),
  labs = [];
async function fresh() {
  const name = "wt_lab_" + randomBytes(8).toString("hex");
  await owner.query("CREATE DATABASE " + name);
  const db = openDatabase({ ...process.env, DB_NAME: name });
  labs.push({ db, name });
  await migrate(db);
  return db;
}
try {
  const src = await fresh(),
    dst = await fresh();
  let id, code;
  await run(src, async (request) => {
    code = (await request("register", credentials)).recoveryCode;
    id = (await request("state")).user.id;
    await request(
      "preferences",
      { zone: "UTC", target: 5, goal: "Energy", minutes: 3 },
      "PUT",
    );
    const step = { title: "Pause", instruction: "Take a break", seconds: 15 };
    const r = await request(
      "routines",
      {
        title: "Restore fixture",
        description: "",
        goal: "Energy",
        cover: 1,
        steps: [step],
      },
      "POST",
      201,
    );
    await request("bookmarks/" + r.id, {}, "PUT");
    const practice = await request("practices/" + r.id, {}, "POST", 201);
    await request(
      "practices/" + practice.key,
      { seconds: 5, note: "Synthetic", mood: null },
      "PUT",
    );
  });
  console.log("Fixture saved");
  const filters = {
    accounts: "id=?",
    routines: "owner_id=?",
    steps: "routine_id IN (SELECT id FROM routines WHERE owner_id=?)",
    bookmarks: "account_id=?",
    practices: "account_id=?",
  };
  const snapshot = await transaction(src, async (c) => {
    const rows = {};
    for (const [table, predicate] of Object.entries(filters))
      rows[table] = await query(
        c,
        "SELECT * FROM " + table + " WHERE " + predicate,
        [id],
      );
    return JSON.stringify(rows);
  });
  await transaction(dst, async (c) => {
    for (const [table, rows] of Object.entries(JSON.parse(snapshot)))
      for (const row of rows) {
        if (row.snapshot && typeof row.snapshot !== "string")
          row.snapshot = JSON.stringify(row.snapshot);
        await c.query("INSERT INTO " + table + " SET ?", row);
      }
  });
  assert.equal(
    Number((await first(dst, "SELECT COUNT(*) n FROM logins")).n),
    0,
  );
  console.log("Snapshot restored");
  await run(dst, async (request) => {
    await request("login", credentials);
    const s = await request("state");
    assert.equal(s.user.id, id);
    assert.equal(s.user.target, 5);
    assert.ok(
      s.items.find((r) => r.mine && r.saved && r.title === "Restore fixture"),
    );
    assert.equal(s.week.entries[0].snapshot.steps[0].title, "Pause");
    assert.equal(s.week.entries[0].note, "Synthetic");
    await request("logout", {});
  });
  await run(dst, async (request) => {
    const next = randomBytes(20).toString("hex");
    const result = await request("recover", {
      ...credentials,
      password: next,
      code,
    });
    assert.ok(result.recoveryCode && result.recoveryCode !== code);
    await request("state");
    await request("account", { password: next }, "DELETE");
  });
  for (const table of Object.keys(filters))
    assert.equal(
      await first(dst, "SELECT 1 FROM " + table + " WHERE " + filters[table], [
        id,
      ]),
      undefined,
    );
  console.log(
    "Synthetic account backup, clean-schema restore, login, recovery and deletion passed.",
  );
} catch (e) {
  console.error(
    "Drill failed",
    e.code || e.name,
    e.cause?.code || e.errno,
    e.stack?.match(/restore-check.mjs:(\d+)/)?.[1],
  );
  process.exitCode = 1;
} finally {
  for (const { db, name } of labs) {
    await db.end();
    await owner.query("DROP DATABASE " + name);
  }
  await owner.end();
}
