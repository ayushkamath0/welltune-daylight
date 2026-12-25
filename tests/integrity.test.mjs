import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "../tools/http.mjs";
import { query, first, openDatabase } from "../server/db.mjs";
import { createApp } from "../server/app.mjs";
import { migrate } from "../server/migrate.mjs";
import { budget } from "../server/access.mjs";
import { catalog, demoNames } from "../server/catalog.mjs";
import { randomUUID } from "node:crypto";
test("no silent credential or origin defaults", () => {
  assert.throws(() => openDatabase({}));
  assert.throws(() => createApp(null, { ORIGIN: "http://example.org" }));
  assert.throws(() =>
    createApp(null, { ORIGIN: "http://127.0.0.1", VERCEL: "1" }),
  );
});
test("persistence safeguards", async (t) => {
  const h = await harness();
  t.after(() => h.close());
  const zone = "UTC",
    g = h.client(),
    other = h.client();
  const login = await g.request("demo", { zone });
  assert.equal(login.status, 200);
  const u = (await g.request("state")).data.user;
  await other.request("demo", { zone });
  await other.request("state");
  await t.test("opaque guest cookie and no shared caching", async () => {
    assert.match(login.headers.get("set-cookie"), /HttpOnly.*SameSite=Strict/);
    const { digest } = await first(
      h.db,
      "SELECT digest FROM logins WHERE account_id=?",
      [u.id],
    );
    assert.equal(g.cookie.includes(digest), false);
    assert.match(login.headers.get("cache-control"), /no-store/);
  });
  const data = {
    title: demoNames[0],
    description: "",
    steps: catalog[0].steps,
    cover: 1,
    goal: "Energy",
  };
  const r = await g.request("routines", data);
  const path = "routines/" + r.data.id;
  await t.test("independent demo routines and journal", async () => {
    assert.equal(r.status, 201);
    assert.equal((await other.request(path)).status, 404);
    assert.equal(
      (await other.request(path, { ...data, revision: 1 }, "PUT")).status,
      404,
    );
    const practice = await g.request("practices/" + r.data.id, {});
    assert.equal(
      (await other.request("practices/" + practice.data.key, {}, "DELETE"))
        .status,
      404,
    );
    assert.equal(
      (
        await g.request(
          "practices/" + practice.data.key,
          { seconds: 5, mood: null, note: "text" },
          "PUT",
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await g.request(
          "practices/" + practice.data.key,
          { seconds: 5, mood: null, note: "" },
          "PUT",
        )
      ).status,
      200,
    );
  });
  await t.test(
    "loaded steps and duration survive metadata changes",
    async () => {
      const before = (await g.request(path)).data;
      const result = await g.request(
        path,
        { ...data, title: demoNames[1], revision: 1, steps: before.steps },
        "PUT",
      );
      assert.equal(result.status, 200);
      const after = (await g.request(path)).data;
      assert.equal(after.seconds, 180);
      assert.deepEqual(after.steps, before.steps);
      assert.equal(
        (await g.request("state")).data.items.find((i) => i.id === r.data.id)
          .seconds,
        180,
      );
    },
  );
  await t.test("duplicate position rejected by database", async () => {
    await assert.rejects(
      query(h.db, "INSERT INTO steps VALUES(?,0,'duplicate','',5)", [
        r.data.id,
      ]),
      { code: "ER_DUP_ENTRY" },
    );
  });
  await t.test("demo replacement erases prior data", async () => {
    await g.request("reset", { zone });
    for (const table of ["bookmarks", "practices", "logins"])
      assert.equal(
        (
          await first(
            h.db,
            "SELECT COUNT(*) AS n FROM " + table + " WHERE account_id=?",
            [u.id],
          )
        ).n,
        0,
      );
    assert.equal((await other.request("state")).status, 200);
  });
  await t.test("shared budget caps concurrent admissions", async () => {
    const key = randomUUID();
    await budget(h.db, key, 1, 60);
    await assert.rejects(budget(h.db, key, 1, 60), { status: 429 });
  });
  await t.test("invalid plan and session data never committed", async () => {
    assert.equal(
      (
        await other.request(
          "preferences",
          { minutes: -1, goal: "Energy", zone, target: 9 },
          "PUT",
        )
      ).status,
      400,
    );
    assert.equal((await other.request("state")).data.user.target, 3);
    assert.equal(
      (
        await other.request("register", {
          handle: "chris",
          password: "short",
          zone,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await h
          .client()
          .request("register", { handle: "chris", password: "short", zone })
      ).status,
      400,
    );
  });
  await t.test("schema drift detection", async () => {
    await query(
      h.owner,
      "UPDATE schema_history SET checksum='changed' WHERE version=1",
    );
    await assert.rejects(migrate(h.owner), /Changed migration/);
  });
});
