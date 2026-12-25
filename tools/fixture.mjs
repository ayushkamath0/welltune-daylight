import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { openDatabase, first } from "../server/db.mjs";
import { migrate } from "../server/migrate.mjs";
export const localDir = path.resolve(process.env.WT_LAB_DIR || ".local");
export function localConfig() {
  const file = path.join(localDir, "mysql.json");
  if (!fs.existsSync(file)) throw Error("Run npm run local -- setup first.");
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
export function localAdmin() {
  const secrets = localConfig();
  return openDatabase({
    DB_HOST: "127.0.0.1",
    DB_PORT: secrets.port,
    DB_NAME: "mysql",
    DB_USER: "root",
    DB_PASS: secrets.root,
    DB_KEY: path.join(localDir, "data/public_key.pem"),
  });
}
export function localEnv(name = "welltune_daylight") {
  const cfg = localConfig();
  return {
    DB_HOST: "127.0.0.1",
    DB_PORT: cfg.port,
    DB_USER: "daylight_app",
    DB_PASS: cfg.app,
    DB_KEY: path.join(localDir, "data/public_key.pem"),
    DB_NAME: name,
    ORIGIN: "http://127.0.0.1:4178",
    PORT: 4178,
  };
}
export async function lab({ bench = false, ownerLimit } = {}) {
  const ci = process.env.TEST_DB_NAME;
  const name = ci || "wt_lab_" + randomBytes(6).toString("hex");
  if (!/^wt_lab_[a-z0-9_]+$/.test(name))
    throw Error("Only dedicated wt_lab_ schemas are allowed");
  const root = ci ? null : localAdmin();
  if (root) {
    await root.query(
      "CREATE DATABASE " +
        name +
        " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
    );
    await root.query(
      "GRANT SELECT,INSERT,UPDATE,DELETE ON " +
        name +
        ".* TO 'daylight_app'@'localhost'",
    );
  }
  const env = ci ? { ...process.env, DB_NAME: name } : localEnv(name);
  const owner = openDatabase({
    ...env,
    ...(root ? { DB_USER: "root", DB_PASS: localConfig().root } : {}),
    DB_POOL: ownerLimit || env.DB_POOL,
  });
  const db = openDatabase(env);
  const close = async () => {
    await db.end();
    await owner.end();
    if (root) {
      await root.query("DROP DATABASE " + name);
      await root.end();
    }
  };
  try {
    if (
      ci &&
      (
        await first(
          owner,
          "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE()",
        )
      ).n
    )
      throw Error("CI needs an empty test schema");
    await migrate(owner);
    if (bench && ci) throw Error("Run benchmarks locally");
    return { db, owner, close, env };
  } catch (e) {
    await close();
    throw e;
  }
}
