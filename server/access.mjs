import { query, first, transaction } from "./db.mjs";
import {
  hash,
  token,
  requireThat,
  encode,
  matches,
  sign,
  zone,
  Problem,
} from "./domain.mjs";
import { sample } from "./records.mjs";
import { z } from "zod";
export const cookieKey = (secure) => (secure ? "__Host-wt" : "wt_local");
export const cookieOptions = (secure) => ({
  secure,
  httpOnly: true,
  sameSite: "strict",
  path: "/",
});
export async function budget(db, scope, limit, seconds) {
  const k = hash(scope);
  // Atomic increment for all warm instances. Expired counters are reused.
  await query(
    db,
    `INSERT INTO budgets(scope_key,hits,until_at) VALUES (?,1,UTC_TIMESTAMP()+INTERVAL ? SECOND)
 ON DUPLICATE KEY UPDATE hits=IF(until_at<=UTC_TIMESTAMP(),1,hits+1),until_at=IF(until_at<=UTC_TIMESTAMP(),UTC_TIMESTAMP()+INTERVAL ? SECOND,until_at)`,
    [k, seconds, seconds],
  );
  const row = await first(db, "SELECT hits FROM budgets WHERE scope_key=?", [
    k,
  ]);
  requireThat(
    row && row.hits <= limit,
    429,
    "Please wait before trying again.",
  );
}
export async function identify(db, req, secure) {
  const value = req.headers.cookie
    ?.split(/;\s*/)
    .find((x) => x.startsWith(cookieKey(secure) + "="))
    ?.split("=")[1];
  if (!/^[a-f0-9]{64}$/.test(value || "")) return null;
  const digest = hash(value);
  const row = await first(
    db,
    `SELECT a.id,a.handle,a.goal,a.minutes,a.target,a.zone,a.onboarded,a.guest_until AS guestUntil FROM logins l JOIN accounts a ON a.id=l.account_id WHERE l.digest=? AND l.expires>UTC_TIMESTAMP() AND (a.guest_until IS NULL OR a.guest_until>UTC_TIMESTAMP())`,
    [digest],
  );
  if (!row) return null;
  return {
    digest,
    user: { ...row, guest: !!row.guestUntil, onboarded: !!row.onboarded },
  };
}
export async function clearOld(db) {
  await query(
    db,
    "DELETE FROM accounts WHERE guest_until<=UTC_TIMESTAMP() LIMIT 12",
  );
  await query(db, "DELETE FROM logins WHERE expires<=UTC_TIMESTAMP() LIMIT 50");
  await query(
    db,
    "DELETE FROM budgets WHERE until_at<=UTC_TIMESTAMP() LIMIT 100",
  );
}
async function issue(c, id, guest, raw) {
  const ttl = guest ? 2700 : 604800;
  await query(
    c,
    "INSERT INTO logins(digest,account_id,expires) VALUES(?,?,UTC_TIMESTAMP()+INTERVAL ? SECOND)",
    [hash(raw), id, ttl],
  );
  return ttl;
}
export async function establish(db, req, res, secure, kind, address) {
  const { viewer } = res.locals;
  const guest = kind === "demo" || kind === "reset";
  if (kind === "reset")
    requireThat(
      viewer?.user.guest && req.get("X-WellTune") === String(viewer.user.id),
      403,
      "Open a sample session first.",
    );
  else
    requireThat(
      !viewer && req.get("X-WellTune") === "start",
      409,
      "Reload to continue with the current account.",
    );
  if (guest) await budget(db, "demo-attempts", 120, 3600);
  await budget(db, "entry:" + address, 24, 300);
  const raw = token();
  let ttl;
  if (guest) {
    const data = z.strictObject({ zone }).parse(req.body);
    data.zone = "UTC";
    await budget(db, "guests:" + address, 12, 600);
    await budget(db, "demo-global", 48, 3600);
    await budget(db, "demo-day", 180, 86400);
    await clearOld(db);
    ttl = await transaction(db, async (c) => {
      if (viewer)
        requireThat(
          (
            await query(
              c,
              "DELETE FROM accounts WHERE id=? AND guest_until IS NOT NULL",
              [viewer.user.id],
            )
          ).affectedRows === 1,
          401,
          "This demo ended.",
        );
      const { insertId } = await query(
        c,
        "INSERT INTO accounts(guest_until,zone,onboarded) VALUES(UTC_TIMESTAMP()+INTERVAL 45 MINUTE,?,1)",
        [data.zone],
      );
      await sample(c, insertId, data.zone);
      return issue(c, insertId, true, raw);
    });
  } else {
    const data = sign.parse(req.body);
    await budget(db, "auth:" + data.handle, 8, 600);
    const registering = kind === "register";
    if (registering) {
      await budget(db, "registrations", 50, 3600);
      requireThat(
        !/^(.)\1+$/u.test(data.password) &&
          ![
            "123456789012345",
            "passwordpassword",
            "correcthorsebatterystaple",
          ].includes(data.password.toLowerCase()),
        400,
        "Choose a less predictable passphrase.",
      );
    }
    const account = registering
      ? null
      : await first(
          db,
          "SELECT id,password_hash FROM accounts WHERE handle=? AND guest_until IS NULL",
          [data.handle],
        );
    if (!registering)
      requireThat(
        await matches(data.password, account?.password_hash),
        401,
        "Check your username and passphrase.",
      );
    const secret = registering ? await encode(data.password) : null;
    await clearOld(db);
    try {
      ttl = await transaction(db, async (c) => {
        const id = registering
          ? (
              await query(
                c,
                "INSERT INTO accounts(handle,password_hash,zone) VALUES(?,?,?)",
                [data.handle, secret, data.zone],
              )
            ).insertId
          : account.id;
        return issue(c, id, false, raw);
      });
    } catch (e) {
      if (e.code === "ER_DUP_ENTRY")
        throw new Problem(409, "Please choose a different username.");
      throw e;
    }
  }
  res.cookie(cookieKey(secure), raw, {
    ...cookieOptions(secure),
    maxAge: ttl * 1000,
  });
  res.json({ ok: true });
}
