import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "../tools/http.mjs";
import { recommend, monday, localDay, routine } from "../server/domain.mjs";
import { first, query, transaction } from "../server/db.mjs";
import { migrate } from "../server/migrate.mjs";
import { catalog } from "../server/catalog.mjs";
import { randomUUID } from "node:crypto";
const zone = "America/Chicago";
test("calendar and DST", () => {
  assert.equal(monday("2026-05-17"), "2026-05-11");
  assert.equal(localDay(zone, new Date("2026-03-08T03:00Z")), "2026-03-07");
});
test("goal and duration", () => {
  assert.equal(recommend(catalog, { goal: "Mindfulness", minutes: 2 }).id, 6);
  assert.equal(recommend(catalog, { goal: "Energy", minutes: 5 }).id, 2);
});
test("bad steps", () => {
  assert.throws(() => routine.parse({ steps: [] }));
});
test("MySQL and HTTP", async (t) => {
  const h = await harness();
  t.after(() => h.close());
  const a = h.client(),
    b = h.client(),
    g = h.client(),
    j = h.client();
  const req = async (c, path, body, method, status = 200) => {
    const r = await c.request(path, body, method);
    assert.equal(
      r.status,
      status,
      path + " " + r.status + " " + (r.data.error || ""),
    );
    return r.data;
  };
  const cred = { handle: "tester", password: randomUUID(), zone };
  await t.test("repeat migrations and readiness", async () => {
    await migrate(h.owner);
    await req(a, "health");
  });
  await t.test("anonymous and origin", async () => {
    await req(a, "state", null, "GET", 401);
    assert.equal(
      (await a.request("demo", { zone }, "POST", "https://example.org")).status,
      403,
    );
  });
  for (const [c, name] of [
    [a, "tester"],
    [b, "neighbor"],
    [g, null],
    [j, null],
  ]) {
    await req(
      c,
      name ? "register" : "demo",
      name ? { ...cred, handle: name } : { zone },
    );
    await req(c, "state");
  }
  const data = {
    title: "Quiet",
    goal: "Mindfulness",
    cover: 0,
    description: "",
    steps: catalog[0].steps,
    shared: false,
  };
  const { id } = await req(a, "routines", data, "POST", 201);
  const p = "routines/" + id;
  for (const [path, body, method] of [
    [p, null, "GET"],
    [p, { ...data, revision: 1 }, "PUT"],
    [p, { revision: 1 }, "DELETE"],
    ["bookmarks/" + id, {}, "PUT"],
    ["practices/" + id, {}, "POST"],
  ])
    await t.test("private " + method + " " + path, () =>
      req(b, path, body, method, 404),
    );
  await t.test("missing steps rejected", async () => {
    await req(a, p, { ...data, revision: 1, steps: [] }, "PUT", 400);
    assert.deepEqual((await req(a, p)).steps, data.steps);
  });
  await t.test("simultaneous edits", async () => {
    const r = await Promise.all(
      [1, 2].map(() =>
        a.request(p, { ...data, shared: true, revision: 1 }, "PUT"),
      ),
    );
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  });
  await t.test("demo boundary", async () => {
    await req(g, p, null, "GET", 404);
    await req(g, "routines", data, "POST", 400);
  });
  const { key } = await req(b, "practices/" + id, {}, "POST", 201),
    entry = { seconds: 25, mood: "Good", note: "private" };
  await t.test("cross journal write/delete", async () => {
    for (const method of ["PUT", "DELETE"])
      await req(a, "practices/" + key, entry, method, 404);
  });
  await t.test("duplicate finish and privacy", async () => {
    await Promise.all(
      [1, 2].map(() => req(b, "practices/" + key, entry, "PUT")),
    );
    assert.equal((await req(a, "state")).week.entries.length, 0);
  });
  await t.test("late cancellation preserves committed history", async () => {
    const path = "practices/" + key + "/cancel";
    await req(a, path, {}, "DELETE", 404);
    assert.equal((await req(b, path, {}, "DELETE")).completed, true);
    assert.equal((await req(b, "state")).week.entries.length, 1);
    const pending = await req(b, "practices/" + id, {}, "POST", 201);
    const fresh = "practices/" + pending.key;
    await req(b, fresh, {}, "DELETE", 404);
    assert.equal(
      (await req(b, fresh + "/cancel", {}, "DELETE")).completed,
      false,
    );
    await req(b, fresh, entry, "PUT", 404);
  });
  await t.test("snapshot survives edit and deletion", async () => {
    await req(a, p, { ...data, title: "Changed", revision: 2 }, "PUT");
    await req(a, p, { revision: 3 }, "DELETE");
    const rows = (await req(b, "state")).week.entries;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].snapshot.title, "Quiet");
    assert.equal(rows[0].routineId, null);
    assert.equal(rows[0].note, "private");
  });
  await t.test("rollback", async () => {
    await assert.rejects(
      transaction(h.db, async (c) => {
        await query(c, "UPDATE accounts SET target=6 WHERE handle='tester'");
        throw Error("abort");
      }),
    );
    assert.equal(
      (await first(h.db, "SELECT target FROM accounts WHERE handle='tester'"))
        .target,
      3,
    );
  });
  await t.test(
    "guest reset revokes old token and leaves other guest intact",
    async () => {
      const old = g.cookie,
        other = (await req(j, "state")).user.id;
      await req(g, "reset", { zone });
      g.cookie = old;
      await req(g, "state", null, "GET", 401);
      assert.equal((await req(j, "state")).user.id, other);
    },
  );
  await t.test("expiration", async () => {
    await query(
      h.db,
      "UPDATE logins SET expires=UTC_TIMESTAMP() WHERE account_id IN (SELECT id FROM accounts WHERE handle='neighbor')",
    );
    await req(b, "state", null, "GET", 401);
  });
  await t.test("logout and sign in again", async () => {
    const cookie = a.cookie;
    await req(a, "logout", {});
    a.cookie = cookie;
    await req(a, "state", null, "GET", 401);
    const c = h.client();
    await req(c, "login", { ...cred, password: randomUUID() }, "POST", 401);
    await req(c, "login", cred);
    await req(c, "state");
    await req(c, "account", { password: cred.password }, "DELETE");
    await req(c, "state", null, "GET", 401);
  });
});
