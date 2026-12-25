import { createApp } from "../server/app.mjs";
import { lab } from "./fixture.mjs";
export async function harness(bench = false, demoOnly = false) {
  const l = await lab({ bench }),
    cfg = { DEMO_ONLY: demoOnly ? "1" : "0", ORIGIN: "http://127.0.0.1:4197" };
  const server = createApp(l.db, cfg).listen(4197, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const client = () => {
    let cookie = "",
      actor = "start";
    async function request(
      path,
      body,
      method = body ? "POST" : "GET",
      origin = cfg.ORIGIN,
    ) {
      const res = await fetch(cfg.ORIGIN + "/api/" + path, {
        method,
        headers: {
          origin,
          cookie,
          "content-type": "application/json",
          "x-welltune": actor,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.headers.has("set-cookie"))
        cookie = res.headers.get("set-cookie").split(";")[0];
      const data = await res.json();
      if (data.user) actor = String(data.user.id);
      return { status: res.status, data, headers: res.headers };
    }
    return {
      request,
      get cookie() {
        return cookie;
      },
      set cookie(v) {
        cookie = v;
      },
    };
  };
  return {
    ...l,
    client,
    url: cfg.ORIGIN,
    async close() {
      server.close();
      await l.close();
    },
  };
}
