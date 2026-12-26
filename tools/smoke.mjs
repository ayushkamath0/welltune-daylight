import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function smoke(origin, members = false) {
  const base = new URL(origin);
  assert.equal(base.origin, origin);
  const secure = base.protocol === "https:";
  assert.ok(secure || base.hostname === "127.0.0.1");
  const options = { redirect: "error", signal: AbortSignal.timeout(60000) };
  const root = await fetch(origin, options);
  assert.equal(root.status, 200);
  assert.match(await root.text(), /WellTune/i);
  function client() {
    let cookie = "",
      actor = "start";
    async function call(
      path,
      body,
      expected = 200,
      method = body ? "POST" : "GET",
    ) {
      const r = await fetch(origin + "/api/" + path, {
        ...options,
        method,
        headers: {
          origin,
          cookie,
          "X-WellTune": actor,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(r.status, expected, path + " status " + r.status);
      assert.match(r.headers.get("cache-control") || "", /no-store/);
      if (r.headers.has("set-cookie")) {
        const value = r.headers.get("set-cookie");
        cookie = value.split(";")[0];
        if (
          !/HttpOnly/i.test(value) ||
          !/SameSite=Strict/i.test(value) ||
          (secure &&
            (!value.startsWith("__Host-wt=") || !/; Secure/i.test(value)))
        )
          throw Error("cookie policy");
      }
      const data = await r.json();
      if (data.user) actor = String(data.user.id);
      return data;
    }
    return {
      call,
      copy: () => cookie,
      use: (v) => {
        cookie = v;
      },
    };
  }
  const a = client(),
    b = client();
  const zone = "UTC";
  assert.equal((await a.call("access")).demoOnly, !members);
  assert.equal((await a.call("health")).ready, true);
  await a.call("register", {}, members ? 400 : 404);
  try {
    for (const c of [a, b]) await c.call("demo", { zone });
    const initial = await a.call("state"),
      other = await b.call("state");
    assert.ok(initial.user.guest && other.user.guest);
    assert.notEqual(initial.user.id, other.user.id);
    const { demoNames, prompts } = initial.options;
    const [title, instruction] = prompts[0];
    const { id } = await a.call(
      "routines",
      {
        title: demoNames[0],
        goal: "Energy",
        cover: 1,
        description: "",
        shared: false,
        steps: [{ title, instruction, seconds: 10 }],
      },
      201,
    );
    await a.call("routines/" + id);
    await b.call("routines/" + id, undefined, 404);
    const revoked = client();
    revoked.use(a.copy());
    await a.call("reset", { zone });
    await revoked.call("state", undefined, 401);
    assert.notEqual((await a.call("state")).user.id, initial.user.id);
    assert.equal((await b.call("state")).user.id, other.user.id);
  } finally {
    const exits = await Promise.allSettled(
      [a, b].filter((c) => c.copy()).map((c) => c.call("logout", {})),
    );
    assert.ok(exits.every((e) => e.status === "fulfilled"));
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await smoke(process.argv[2], process.argv.includes("--members"));
    console.log("Demo smoke passed");
  } catch (e) {
    console.error("Smoke failed", e.code || e.name);
    process.exitCode = 1;
  }
}
