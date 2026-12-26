import { timingSafeEqual } from "node:crypto";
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
  let ttl, recoveryCode;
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
    const recovering = kind === "recover";
    const schema = recovering
      ? sign.extend({ code: z.string().trim().max(128) })
      : sign;
    const data = schema.parse(req.body);
    await budget(db, "member-attempts", 100, 600);
    await budget(db, "auth:" + data.handle, 8, 600);
    const registering = kind === "register";
    if (registering) {
      await budget(db, "signup:" + address, 5, 3600);
      await budget(db, "registrations", 25, 3600);
      await budget(db, "member-day", 50, 86400);
    }
    if (registering || recovering) {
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
    if (recovering) {
      const digest = account?.password_hash?.split(":")[3];
      const valid = timingSafeEqual(
        Buffer.from(hash(data.code)),
        Buffer.from(digest || "0".repeat(64)),
      );
      requireThat(
        valid && digest,
        400,
        "Check your username and recovery code.",
      );
    } else if (!registering)
      requireThat(
        await matches(data.password, account?.password_hash),
        401,
        "Check your username and passphrase.",
      );
    // s1:salt:scrypt[:recovery digest] fits VARCHAR(250) and retains legacy logins.
    if (registering || recovering) recoveryCode = token().slice(0, 40);
    const secret = recoveryCode
      ? (await encode(data.password)) + ":" + hash(recoveryCode)
      : null;
    await clearOld(db);
    try {
      ttl = await transaction(db, async (c) => {
        if (!registering) {
          const locked = await first(
            c,
            "SELECT password_hash FROM accounts WHERE id=? AND guest_until IS NULL FOR UPDATE",
            [account.id],
          );
          requireThat(
            locked?.password_hash === account.password_hash,
            409,
            "Account changed. Sign in again.",
          );
          if (recovering) {
            await query(c, "UPDATE accounts SET password_hash=? WHERE id=?", [
              secret,
              account.id,
            ]);
            await query(c, "DELETE FROM logins WHERE account_id=?", [
              account.id,
            ]);
          }
        } else {
          // Serialize enrollment against the shared admission counter.
          await first(
            c,
            "SELECT hits FROM budgets WHERE scope_key=? FOR UPDATE",
            [hash("member-day")],
          );
          requireThat(
            Number(
              (
                await first(
                  c,
                  "SELECT COUNT(*) n FROM accounts WHERE guest_until IS NULL",
                )
              ).n,
            ) < 250,
            429,
            "Registration is full. Sign in or try the demo.",
          );
        }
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
  res.json({ ok: true, recoveryCode });
}
