import express from "express";
import path from "node:path";
import { z } from "zod";
import { first, query, transaction } from "./db.mjs";
import { ready } from "./migrate.mjs";
import {
  identify,
  clearOld,
  cookieKey,
  cookieOptions,
  establish,
  budget,
} from "./access.mjs";
import {
  Problem,
  requireThat,
  numeric,
  uuid,
  plan,
  routine,
  update,
  finish,
  recommend,
  matches,
} from "./domain.mjs";
import {
  history,
  detail,
  saveRoutine,
  library,
  startPractice,
  finishPractice,
  bookmark,
} from "./records.mjs";
import { demoNames, moods, goals, prompts } from "./catalog.mjs";

export function createApp(db, config) {
  const app = express();
  const { ORIGIN: origin } = config;
  const base = new URL(origin);
  const secure = base.protocol === "https:";
  const hosted = secure || !!config.VERCEL;
  const demoOnly = hosted ? config.DEMO_ONLY !== "0" : config.DEMO_ONLY === "1";
  const limited = hosted || demoOnly;
  if (
    base.origin !== origin ||
    (!secure &&
      (config.VERCEL ||
        base.protocol !== "http:" ||
        !["localhost", "127.0.0.1"].includes(base.hostname)))
  )
    throw Error("Invalid origin. Use HTTPS outside loopback.");
  app.disable("x-powered-by");
  const attempts = new Map();
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    });
    if (secure) res.set("Strict-Transport-Security", "max-age=31536000");
    next();
  });
  const api = express.Router();
  app.use("/api", api);
  api.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const address = config.VERCEL
      ? req.get("x-vercel-forwarded-for")?.split(",")[0] || req.ip
      : req.ip;
    res.locals.address = address;
    const now = Date.now();
    if (attempts.size >= 2000)
      for (const [k, row] of attempts) if (row.reset <= now) attempts.delete(k);
    requireThat(
      attempts.size < 2000 || attempts.has(address),
      429,
      "Please retry later.",
    );
    let item = attempts.get(address);
    if (!item || item.reset <= now) {
      item = { n: 0, reset: now + 60000 };
      attempts.set(address, item);
    }
    requireThat(
      ++item.n <= 360,
      429,
      "Request limit reached. Give it a minute.",
    );
    const write = !["GET", "HEAD"].includes(req.method);
    if (req.headers.origin)
      requireThat(req.headers.origin === origin, 403, "Origin denied.");
    if (write) {
      requireThat(
        req.headers.origin === origin &&
          req.get("X-WellTune") &&
          req.get("Sec-Fetch-Site") !== "cross-site",
        403,
        "Request denied.",
      );
      requireThat(req.is("application/json"), 415, "Expected JSON.");
    }
    next();
  });
  api.get("/access", (req, res) => res.json({ demoOnly }));
  api.get("/cleanup", async (req, res) => {
    requireThat(
      req.method === "GET" &&
        config.CRON_SECRET?.length >= 32 &&
        req.get("Authorization") === "Bearer " + config.CRON_SECRET,
      404,
      "Unknown route.",
    );
    await clearOld(db);
    res.json({ ok: true });
  });
  // Across function instances, bound admitted DB work. Avoid a hot counter
  // during a sustained rejection window. Logout and cleanup remain reachable.
  let retryAt = 0;
  api.use(async (req, res, next) => {
    if (!limited || req.path === "/logout") return next();
    if (config.DEMO_PAUSED === "1")
      throw new Problem(503, "WellTune is resting. Please try again later.");
    if (req.path === "/state" && !req.headers.cookie && req.method === "GET")
      throw new Problem(401, "Open a new demo.");
    requireThat(
      Date.now() >= retryAt,
      429,
      "WellTune is busy. Please try again shortly.",
    );
    try {
      await budget(db, "release-global", 300, 60);
    } catch (err) {
      if (err.status === 429) retryAt = Date.now() + 10000;
      throw err;
    }
    next();
  });
  api.get("/health", async (req, res) => {
    await ready(db);
    res.json({ ready: true });
  });
  api.use((req, res, next) => {
    if (demoOnly && /^\/(register|login|account|recover)\/?$/i.test(req.path))
      throw new Problem(404, "Unknown route.");
    next();
  });
  api.use(express.json({ limit: "64kb", strict: true }));
  api.use(async (req, res, next) => {
    const viewer = await identify(db, req, secure);
    if (limited) {
      requireThat(
        !demoOnly || !viewer || viewer.user.guest,
        401,
        "Open a new demo.",
      );
      if (viewer && req.path !== "/logout")
        await budget(db, "reads-and-writes:" + viewer.user.id, 180, 60);
    }
    if (viewer) viewer.user.privateOnly = hosted;
    res.locals.viewer = viewer;
    next();
  });
  for (const kind of demoOnly
    ? ["demo", "reset"]
    : ["register", "login", "recover", "demo", "reset"])
    api.post("/" + kind, async (req, res) =>
      establish(db, req, res, secure, kind, res.locals.address),
    );
  api.use(async (req, res, next) => {
    const viewer = res.locals.viewer;
    requireThat(viewer, 401, "Your session ended. Sign in or open a new demo.");
    const u = viewer.user;
    res.locals.u = u;
    if (req.path !== "/state" || req.method !== "GET")
      requireThat(
        req.get("X-WellTune") === String(u.id),
        401,
        "This account changed. Reload to continue.",
      );
    if (!["GET", "HEAD"].includes(req.method) && req.path !== "/logout")
      await budget(db, "writes:" + u.id, u.guest ? 100 : 180, 600);
    next();
  });
  api.get("/state", async (req, res) => {
    const u = res.locals.u;
    const page = await library(db, u, 0);
    const week = await history(db, u, 0);
    res.json({
      ...page,
      week,
      user: u,
      recommendation: recommend(page.items, u),
      options: { goals, moods, demoNames, prompts },
    });
  });
  api.get("/library", async (req, res) =>
    res.json(await library(db, res.locals.u, numeric.parse(req.query.after))),
  );
  api.get("/history", async (req, res) => {
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .max(5200)
      .parse(req.query.week);
    res.json(await history(db, res.locals.u, offset));
  });
  api.put("/preferences", async (req, res) => {
    const d = plan.parse(req.body);
    await query(
      db,
      "UPDATE accounts SET goal=?,minutes=?,target=?,zone=?,onboarded=1 WHERE id=?",
      [
        d.goal,
        d.minutes,
        d.target,
        res.locals.u.guest ? "UTC" : d.zone,
        res.locals.u.id,
      ],
    );
    res.json({ ok: true });
  });
  api.post("/logout", async (req, res) => {
    const { user, digest } = res.locals.viewer;
    if (user.guest)
      await query(
        db,
        "DELETE FROM accounts WHERE id=? AND guest_until IS NOT NULL",
        [user.id],
      );
    else
      await query(db, "DELETE FROM logins WHERE digest=? AND account_id=?", [
        digest,
        user.id,
      ]);
    res
      .clearCookie(cookieKey(secure), cookieOptions(secure))
      .json({ ok: true });
  });
  api.delete("/account", async (req, res) => {
    const u = res.locals.u;
    requireThat(!u.guest, 403, "Use End demo to clear this sample.");
    await budget(db, "delete:" + u.id, 5, 600);
    const data = z
      .strictObject({ password: z.string().max(256) })
      .parse(req.body);
    const row = await first(
      db,
      "SELECT password_hash FROM accounts WHERE id=?",
      [u.id],
    );
    requireThat(
      await matches(data.password, row?.password_hash),
      403,
      "Check your passphrase.",
    );
    requireThat(
      (
        await query(db, "DELETE FROM accounts WHERE id=? AND password_hash=?", [
          u.id,
          row.password_hash,
        ])
      ).affectedRows === 1,
      409,
      "Account changed. Sign in again.",
    );
    res
      .clearCookie(cookieKey(secure), cookieOptions(secure))
      .json({ ok: true });
  });
  api.get("/routines/:id", async (req, res) =>
    res.json(
      await transaction(db, (c) =>
        detail(c, res.locals.u, numeric.parse(req.params.id)),
      ),
    ),
  );
  api.post("/routines", async (req, res) =>
    res
      .status(201)
      .json(await saveRoutine(db, res.locals.u, null, routine.parse(req.body))),
  );
  api.put("/routines/:id", async (req, res) =>
    res.json(
      await saveRoutine(
        db,
        res.locals.u,
        numeric.parse(req.params.id),
        update.parse(req.body),
      ),
    ),
  );
  api.delete("/routines/:id", async (req, res) => {
    const { revision } = z
      .strictObject({ revision: z.number().int().positive() })
      .parse(req.body);
    const id = numeric.parse(req.params.id),
      u = res.locals.u;
    const result = await query(
      db,
      "DELETE FROM routines WHERE owner_id=? AND id=? AND revision=?",
      [u.id, id, revision],
    );
    if (!result.affectedRows) {
      requireThat(
        await first(db, "SELECT id FROM routines WHERE owner_id=? AND id=?", [
          u.id,
          id,
        ]),
      );
      throw new Problem(409, "Routine changed. Reopen it first.");
    }
    res.json({ ok: true });
  });
  for (const verb of ["put", "delete"])
    api[verb]("/bookmarks/:id", async (req, res) => {
      await bookmark(
        db,
        res.locals.u,
        numeric.parse(req.params.id),
        verb === "put",
      );
      res.json({ ok: true });
    });
  api.post("/practices/:id", async (req, res) =>
    res
      .status(201)
      .json(
        await startPractice(db, res.locals.u, numeric.parse(req.params.id)),
      ),
  );
  api.put("/practices/:key", async (req, res) =>
    res.json(
      await finishPractice(
        db,
        res.locals.u,
        uuid.parse(req.params.key),
        finish.parse(req.body),
      ),
    ),
  );
  // A late close may race a committed PUT. Test completion in the DELETE itself.
  api.delete("/practices/:key/cancel", async (req, res) => {
    const args = [uuid.parse(req.params.key), res.locals.u.id];
    const result = await query(
      db,
      "DELETE FROM practices WHERE id=? AND account_id=? AND finished_at IS NULL",
      args,
    );
    if (!result.affectedRows)
      requireThat(
        await first(
          db,
          "SELECT id FROM practices WHERE id=? AND account_id=? AND finished_at IS NOT NULL",
          args,
        ),
      );
    res.json({ completed: !result.affectedRows });
  });
  api.delete("/practices/:key", async (req, res) => {
    requireThat(
      (
        await query(
          db,
          "DELETE FROM practices WHERE id=? AND account_id=? AND finished_at IS NOT NULL",
          [uuid.parse(req.params.key), res.locals.u.id],
        )
      ).affectedRows,
    );
    res.json({ ok: true });
  });
  api.use(() => {
    throw new Problem(404, "Unknown route.");
  });
  if (!config.VERCEL)
    app.use(
      express.static(path.resolve("dist"), {
        index: "index.html",
        dotfiles: "deny",
      }),
    );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status =
      err instanceof Problem
        ? err.status
        : err instanceof z.ZodError || err.type === "entity.parse.failed"
          ? 400
          : err.type === "entity.too.large"
            ? 413
            : 503;
    if (status === 503) console.error("Service error", err.code || err.name);
    if (status === 429 || status === 503)
      res.set("Retry-After", status === 503 ? "10" : "60");
    res.status(status).json({
      error:
        err instanceof Problem
          ? err.message
          : status === 503
            ? "WellTune is temporarily unavailable. Please retry."
            : status === 413
              ? "This request is too large."
              : "Please check the fields and try again.",
    });
  });
  return app;
}
