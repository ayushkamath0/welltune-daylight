import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { hash } from "../server/domain.mjs";
import { harness } from "../tools/http.mjs";
import { first } from "../server/db.mjs";
import { createApp } from "../server/app.mjs";
test("member recovery rotates one-use codes, revokes sessions and keeps records", async (t) => {
  const h = await harness();
  t.after(() => h.close());
  const a = h.client(),
    b = h.client(),
    c = h.client();
  const user = { handle: "testmember", password: randomUUID(), zone: "UTC" };
  const start = await a.request("register", user);
  assert.equal(start.status, 200);
  const code = start.data.recoveryCode;
  assert.match(code, /^[a-f0-9]{40}$/);
  const { id } = (await a.request("state")).data.user;
  const stored = (
    await first(h.db, "SELECT password_hash FROM accounts WHERE id=?", [id])
  ).password_hash;
  assert.ok(stored.endsWith(hash(code)) && !stored.includes(code));
  assert.equal((await a.request("bookmarks/1", {}, "PUT")).status, 200);
  assert.equal((await b.request("login", user)).status, 200);
  const next = { ...user, password: randomUUID() };
  assert.equal(
    (await c.request("recover", { ...next, code: "invalid" })).status,
    400,
  );
  const reset = await c.request("recover", { ...next, code });
  assert.equal(reset.status, 200);
  assert.notEqual(reset.data.recoveryCode, code);
  for (const x of [a, b]) assert.equal((await x.request("state")).status, 401);
  const state = (await c.request("state")).data;
  assert.equal(state.user.id, id);
  assert.ok(state.items.find((r) => r.id === 1).saved);
  const fresh = h.client();
  assert.equal((await fresh.request("recover", { ...next, code })).status, 400);
  assert.equal((await fresh.request("login", user)).status, 401);
  assert.equal((await fresh.request("login", next)).status, 200);
  await fresh.request("state");
  assert.equal(
    (await fresh.request("account", { password: next.password }, "DELETE"))
      .status,
    200,
  );
  assert.equal((await c.request("state")).status, 401);
});
test("hosted access defaults to demo and explicit opt-in allows secure signup", async (t) => {
  const h = await harness();
  t.after(() => h.close());

  const app = createApp(h.db, {
    ORIGIN: "https://example.org",
    DEMO_ONLY: "0",
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const submit = async () =>
    fetch(base + "register", {
      method: "POST",
      headers: {
        Origin: "https://example.org",
        "Content-Type": "application/json",
        "X-WellTune": "start",
      },
      body: JSON.stringify({
        handle: "invited",
        password: randomUUID(),
        zone: "UTC",
      }),
    });

  const accepted = await submit();
  assert.equal(accepted.status, 200);
  assert.ok(accepted.headers.get("set-cookie").includes("Secure"));
  const cookie = accepted.headers.get("set-cookie").split(";")[0];
  const current = await (
    await fetch(base + "state", { headers: { cookie } })
  ).json();
  assert.equal(current.user.privateOnly, true);
  const payload = {
    title: "Private",
    description: "",
    goal: "Energy",
    cover: 1,
    steps: [{ title: "Quiet", instruction: "Pause", seconds: 15 }],
  };
  const request = async (body) =>
    fetch(base + "routines", {
      method: "POST",
      headers: {
        cookie,
        Origin: "https://example.org",
        "Content-Type": "application/json",
        "X-WellTune": String(current.user.id),
      },
      body: JSON.stringify(body),
    });
  assert.equal((await request({ ...payload, shared: true })).status, 403);
  assert.equal((await request(payload)).status, 201);
  await h.db.execute("UPDATE budgets SET hits=50 WHERE scope_key=?", [
    hash("member-day"),
  ]);
  assert.equal((await submit()).status, 429);
  const closed = createApp(h.db, { ORIGIN: "https://example.org" }).listen(
    0,
    "127.0.0.1",
  );
  t.after(() => closed.close());
  await new Promise((r) => closed.once("listening", r));
  assert.equal(
    (
      await (
        await fetch("http://127.0.0.1:" + closed.address().port + "/api/access")
      ).json()
    ).demoOnly,
    true,
  );
});
