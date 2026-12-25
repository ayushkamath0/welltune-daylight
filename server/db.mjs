import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";
export function openDatabase(config = process.env) {
  const {
    DB_USER: user,
    DB_PASS: password,
    DB_NAME: database,
    DB_HOST: host,
  } = config;
  if (!user || !password || !database || !host)
    throw new Error("Database configuration required");
  const local = ["127.0.0.1", "localhost"].includes(host);
  const internal =
    host === "db" && config.COMPOSE_LOCAL === "1" && !config.VERCEL;
  if (config.VERCEL && (local || internal))
    throw Error("A hosted database with TLS is required");
  const transport =
    local || internal
      ? config.DB_KEY
        ? { serverPublicKey: readFileSync(config.DB_KEY, "utf8") }
        : {}
      : {
          ssl: {
            rejectUnauthorized: true,
            verifyIdentity: true,
            ...(config.DB_CA ? { ca: config.DB_CA } : {}),
          },
        };
  const limit = Number(config.DB_POOL || (config.VERCEL ? 2 : 8));
  if (!Number.isInteger(limit) || limit < 1 || limit > (config.VERCEL ? 2 : 16))
    throw Error("Invalid pool size");
  return mysql.createPool({
    user,
    password,
    database,
    host,
    port: Number(config.DB_PORT || 3306),
    ...transport,
    connectionLimit: limit,
    queueLimit: 24,
    waitForConnections: true,
    enableKeepAlive: true,
    connectTimeout: 4500,
    maxIdle: config.VERCEL ? 1 : Math.min(limit, 2),
    idleTimeout: 10000,
    timezone: "Z",
    dateStrings: true,
    charset: "utf8mb4",
  });
}
export const query = async (db, sql, params = []) =>
  (await db.execute({ sql, timeout: 7000 }, params))[0];
export const first = async (...args) => (await query(...args))[0];
export async function transaction(db, work) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const value = await work(conn);
    await conn.commit();
    return value;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      conn.destroy();
    }
    throw error;
  } finally {
    conn.release();
  }
}
