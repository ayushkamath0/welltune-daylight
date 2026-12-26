import { randomUUID } from "node:crypto";
import { first, query, transaction } from "./db.mjs";
import { requireThat, localDay, shift, monday, guestInput } from "./domain.mjs";
import { catalog, moods } from "./catalog.mjs";
// A NULL owner identifies a curated, read-only routine. Guest writes can never set shared.
const visible = "(r.owner_id=? OR r.owner_id IS NULL OR (?=0 AND r.shared=1))";
const bind = (u) => [u.id, Number(!!(u.guest || u.privateOnly))];
const fields =
  "r.id,r.title,r.description,r.goal,r.cover,r.seconds,r.step_count AS stepCount,r.revision,r.shared,r.owner_id=? AS mine,r.owner_id IS NULL AS curated";
function normalize(r) {
  return {
    ...r,
    mine: !!r.mine,
    curated: !!r.curated,
    shared: !!r.shared,
    saved: !!r.saved,
  };
}
export async function library(db, u, cursor) {
  const rows = await query(
    db,
    `SELECT ${fields}, b.account_id IS NOT NULL AS saved FROM routines r LEFT JOIN bookmarks b ON b.account_id=? AND b.routine_id=r.id WHERE ${visible} AND r.id>? ORDER BY r.id LIMIT 61`,
    [u.id, u.id, ...bind(u), cursor],
  );
  const items = rows.slice(0, 60).map(normalize);
  return { items, more: rows.length > 60 ? items.at(-1).id : null };
}
export async function detail(c, u, id, lock = false) {
  const r = await first(
    c,
    `SELECT ${fields} FROM routines r WHERE r.id=? AND ${visible} ${lock ? "FOR UPDATE" : ""}`,
    [u.id, id, ...bind(u)],
  );
  requireThat(r);
  const steps = await query(
    c,
    `SELECT s.title,s.instruction,s.seconds FROM steps s JOIN routines r ON r.id=s.routine_id WHERE r.id=? AND ${visible} ORDER BY s.ordinal`,
    [id, ...bind(u)],
  );
  return { ...normalize(r), steps };
}
export async function lockAccount(c, u) {
  requireThat(
    await first(
      c,
      "SELECT id FROM accounts WHERE id=? AND (guest_until IS NULL OR guest_until>UTC_TIMESTAMP()) FOR UPDATE",
      [u.id],
    ),
    401,
    "Sign in again to continue.",
  );
}
export async function saveRoutine(db, u, id, d) {
  if (u.guest) guestInput(d);
  requireThat(!u.privateOnly || !d.shared, 403, "Routines stay private here.");
  if (u.privateOnly)
    requireThat(
      Buffer.byteLength(JSON.stringify(d)) <= 14000,
      400,
      "Shorten the routine instructions before saving.",
    );
  const seconds = d.steps.reduce((n, s) => n + s.seconds, 0);
  requireThat(seconds <= 7200, 400, "Choose a routine of two hours or less.");
  const values = [
    d.title,
    d.description,
    d.goal,
    d.cover,
    d.shared,
    seconds,
    d.steps.length,
  ];
  return transaction(db, async (c) => {
    await lockAccount(c, u);
    if (id) {
      const row = await first(
        c,
        "SELECT revision FROM routines WHERE id=? AND owner_id=? FOR UPDATE",
        [id, u.id],
      );
      requireThat(row);
      requireThat(
        row.revision === d.revision,
        409,
        "This routine changed. Reopen it before editing.",
      );
      await query(
        c,
        "UPDATE routines SET title=?,description=?,goal=?,cover=?,shared=?,seconds=?,step_count=?,revision=revision+1 WHERE id=? AND owner_id=? AND revision=?",
        [...values, id, u.id, d.revision],
      );
      await query(c, "DELETE FROM steps WHERE routine_id=?", [id]);
      if (!d.shared)
        await query(
          c,
          "DELETE FROM bookmarks WHERE routine_id=? AND account_id<>?",
          [id, u.id],
        );
    } else {
      const count = await first(
        c,
        "SELECT COUNT(*) AS n FROM routines WHERE owner_id=?",
        [u.id],
      );
      requireThat(
        count.n < (u.guest ? 10 : 100),
        409,
        "Your library is full. Remove a routine first.",
      );
      id = (
        await query(
          c,
          "INSERT INTO routines(title,description,goal,cover,shared,seconds,step_count,owner_id) VALUES(?,?,?,?,?,?,?,?)",
          [...values, u.id],
        )
      ).insertId;
    }
    await c.query(
      "INSERT INTO steps(routine_id,ordinal,title,instruction,seconds) VALUES ?",
      [d.steps.map((s, i) => [id, i, s.title, s.instruction, s.seconds])],
    );
    return { id, revision: (d.revision || 0) + 1 };
  });
}
export async function bookmark(db, u, id, add) {
  await transaction(db, async (c) => {
    requireThat(
      await first(
        c,
        `SELECT id FROM routines r WHERE r.id=? AND ${visible} FOR UPDATE`,
        [id, ...bind(u)],
      ),
    );
    if (add)
      await query(
        c,
        "INSERT INTO bookmarks(account_id,routine_id) VALUES(?,?) ON DUPLICATE KEY UPDATE account_id=account_id",
        [u.id, id],
      );
    else
      await query(
        c,
        "DELETE FROM bookmarks WHERE account_id=? AND routine_id=?",
        [u.id, id],
      );
  });
}
export function startPractice(db, u, id) {
  return transaction(db, async (c) => {
    await lockAccount(c, u);
    const data = await detail(c, u, id, true);
    await query(
      c,
      "DELETE FROM practices WHERE account_id=? AND finished_at IS NULL AND started_at<UTC_TIMESTAMP()-INTERVAL 1 DAY",
      [u.id],
    );
    if (u.privateOnly && !u.guest) {
      const n = await first(
        c,
        "SELECT COUNT(*) n FROM practices WHERE account_id=?",
        [u.id],
      );
      requireThat(
        n.n < 200,
        409,
        "Your journal is full. Delete an older entry first.",
      );
    }
    const count = await first(
      c,
      "SELECT COUNT(*) AS n FROM practices WHERE account_id=? AND (finished_at IS NULL OR ?=1)",
      [u.id, Number(u.guest)],
    );
    requireThat(
      count.n < (u.guest ? 40 : 25),
      429,
      "Too many open sessions. Try again later or reset the demo.",
    );
    const key = randomUUID();
    await query(
      c,
      "INSERT INTO practices(id,account_id,routine_id,snapshot,started_at) VALUES(?,?,?,?,UTC_TIMESTAMP())",
      [key, u.id, id, JSON.stringify(data)],
    );
    return { key, routine: data };
  });
}
const parse = (s) => (typeof s === "string" ? JSON.parse(s) : s);
export function finishPractice(db, u, key, data) {
  requireThat(
    !u.guest || !data.note,
    400,
    "Demo check-ins use preset answers only.",
  );
  return transaction(db, async (c) => {
    const row = await first(
      c,
      "SELECT seconds,finished_at,snapshot,note,mood FROM practices WHERE id=? AND account_id=? FOR UPDATE",
      [key, u.id],
    );
    requireThat(row);
    if (row.finished_at) {
      requireThat(
        row.seconds === data.seconds &&
          row.mood === data.mood &&
          (row.note || "") === data.note,
        409,
        "This session was already saved.",
      );
      return { key };
    }
    requireThat(
      data.seconds <= parse(row.snapshot).seconds,
      400,
      "Elapsed time exceeds the routine length.",
    );
    await query(
      c,
      "UPDATE practices SET finished_at=UTC_TIMESTAMP(),local_day=?,seconds=?,mood=?,note=? WHERE id=? AND account_id=? AND finished_at IS NULL",
      [localDay(u.zone), data.seconds, data.mood, data.note || null, key, u.id],
    );
    return { key };
  });
}
export const weekSQL = `SELECT id,routine_id AS routineId,local_day AS day,seconds,mood,note,snapshot FROM practices WHERE account_id=? AND local_day>=? AND local_day<? ORDER BY local_day DESC,finished_at DESC,id DESC`;
export async function history(db, u, offset) {
  const now = localDay(u.zone),
    from = shift(monday(now), -7 * offset);
  const rows = await query(db, weekSQL, [u.id, from, shift(from, 7)]);
  const entries = rows.map((row) => ({
    ...row,
    snapshot: parse(row.snapshot),
  }));
  return { today: now, from, entries };
}
export async function sample(c, id, zone) {
  const today = localDay(zone);
  for (const [n, idx, m] of [
    [1, 2, 1],
    [3, 1, 2],
    [5, 3, null],
    [7, 0, 1],
    [10, 5, 3],
  ]) {
    const r = catalog[idx];
    await query(
      c,
      "INSERT INTO practices(id,account_id,routine_id,snapshot,started_at,finished_at,local_day,seconds,mood) VALUES(?,?,?,?,UTC_TIMESTAMP()-INTERVAL ? DAY-INTERVAL ? SECOND,UTC_TIMESTAMP()-INTERVAL ? DAY,?,?,?)",
      [
        randomUUID(),
        id,
        r.id,
        JSON.stringify(r),
        n,
        r.seconds,
        n,
        shift(today, -n),
        r.seconds,
        moods[m] || null,
      ],
    );
  }
  await query(c, "INSERT INTO bookmarks(account_id,routine_id) VALUES(?,4)", [
    id,
  ]);
}
