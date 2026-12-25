import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { first, openDatabase, transaction } from "./db.mjs";
import { migrations } from "./migrations.mjs";
import { catalog } from "./catalog.mjs";
const digest = (statements) =>
  createHash("sha256").update(JSON.stringify(statements)).digest("hex");
export const version = migrations.at(-1)[0];
export async function migrate(db) {
  const legacy = await first(
    db,
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('users','playlists','mood_logs')",
  );
  if (legacy.n)
    throw Error(
      "Refusing to migrate an academic database. Use a new Daylight schema.",
    );
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_history (version INT PRIMARY KEY,checksum CHAR(64) NOT NULL, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
  );
  for (const [v, statements] of migrations) {
    const row = await first(
      db,
      "SELECT checksum FROM schema_history WHERE version=?",
      [v],
    );
    if (row) {
      if (row.checksum !== digest(statements))
        throw Error("Changed migration " + v);
      continue;
    }
    for (const sql of statements) {
      if (
        v === 2 &&
        (await first(
          db,
          "SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='practices' AND index_name='weekly_history'",
        ))
      )
        continue;
      await db.query(sql);
    }
    await transaction(db, async (c) => {
      if (v === 1)
        for (const r of catalog) {
          await c.execute(
            "INSERT INTO routines(id,title,goal,description,cover,seconds,step_count,shared) VALUES(?,?,?,?,?,?,?,1)",
            [
              r.id,
              r.title,
              r.goal,
              r.description,
              r.cover,
              r.seconds,
              r.steps.length,
            ],
          );
          for (const [i, s] of r.steps.entries())
            await c.execute(
              "INSERT INTO steps(routine_id,ordinal,title,instruction,seconds) VALUES(?,?,?,?,?)",
              [r.id, i, s.title, s.instruction, s.seconds],
            );
        }
      await c.execute(
        "INSERT INTO schema_history(version,checksum) VALUES(?,?)",
        [v, digest(statements)],
      );
    });
  }
  await ready(db);
}
export async function ready(db) {
  const row = await first(
    db,
    "SELECT MAX(version) AS v, COUNT(*) AS n FROM schema_history",
  );
  if (row.v !== version || Number(row.n) !== migrations.length)
    throw Error("Schema needs migration");
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const db = openDatabase();
  try {
    await migrate(db);
    console.log("Schema ready at version", version);
  } finally {
    await db.end();
  }
}
