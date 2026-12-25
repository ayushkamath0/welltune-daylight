import { smoke } from "../tools/smoke.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { harness } from "../tools/http.mjs";
import { first, query } from "../server/db.mjs";
import { createApp } from "../server/app.mjs";
import { hash } from "../server/domain.mjs";
import { check } from "../tools/parity.mjs";
import { lab } from "../tools/fixture.mjs";

test("provider parity scenario on local MySQL", async (t) => {
  const h = await lab({ ownerLimit: 2 });
  t.after(() => h.close());
  await check(h.owner);
});
test("hosted smoke scenario on loopback", async (t) => {
  const h = await harness(false, true);
  t.after(() => h.close());
  await smoke(h.url);
});
test("release controls", async (t) => {
  const h = await harness(false, true);
  t.after(() => h.close());
  const a = h.client(),
    b = h.client(),
    zone = "America/Chicago";
  assert.equal((await a.request("access")).data.demoOnly, true);
  for (const path of ["register", "LOGIN/", "account"])
    assert.equal(
      (await a.request(path, {}, path === "account" ? "DELETE" : "POST"))
        .status,
      404,
    );
  const raw = randomBytes(32).toString("hex");
  const m = (await query(h.db, "INSERT INTO accounts(zone) VALUES('UTC')"))
    .insertId;
  await query(
    h.db,
    "INSERT INTO logins VALUES(?,?,UTC_TIMESTAMP()+INTERVAL 1 HOUR)",
    [hash(raw), m],
  );
  const member = h.client();
  member.cookie = "wt_local=" + raw;
  assert.equal((await member.request("state")).status, 401);
  for (const c of [a, b])
    assert.equal((await c.request("demo", { zone })).status, 200);
  const user = async (c) => (await c.request("state")).data.user;
  const u = await user(a),
    v = await user(b);
  assert.equal(u.zone, "UTC");
  assert.notEqual(u.id, v.id);
  const old = a.cookie;
  assert.equal((await a.request("reset", { zone })).status, 200);
  const fresh = await user(a);
  assert.notEqual(fresh.id, u.id);
  a.cookie = old;
  assert.equal((await a.request("state")).status, 401);
  await query(
    h.db,
    "UPDATE accounts SET guest_until=UTC_TIMESTAMP() WHERE id=?",
    [v.id],
  );
  assert.equal((await b.request("state")).status, 401);
  assert.equal((await b.request("cleanup")).status, 404);
  const secret = randomBytes(32).toString("hex");
  const server = createApp(h.db, { ORIGIN: h.url, CRON_SECRET: secret }).listen(
    0,
    "127.0.0.1",
  );
  t.after(() => server.close());
  await new Promise((r) => server.once("listening", r));
  const res = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/cleanup",
    { headers: { authorization: "Bearer " + secret } },
  );
  assert.equal(res.status, 200);
  assert.equal(
    await first(h.db, "SELECT id FROM accounts WHERE id=?", [v.id]),
    undefined,
  );
  assert.ok(
    await first(h.db, "SELECT id FROM accounts WHERE id=?", [fresh.id]),
  );
  await query(h.db, "UPDATE budgets SET hits=180 WHERE scope_key=?", [
    hash("demo-day"),
  ]);
  const denied = await h.client().request("demo", { zone });
  assert.equal(denied.status, 429);
  assert.ok(denied.headers.get("retry-after"));
  await query(h.db, "UPDATE budgets SET hits=300 WHERE scope_key=?", [
    hash("release-global"),
  ]);
  assert.equal((await a.request("health")).status, 429);
  assert.equal((await a.request("access")).status, 200);
});
