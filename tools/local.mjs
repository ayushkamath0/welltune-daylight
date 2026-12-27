import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { openDatabase, first } from "../server/db.mjs";
import { migrate } from "../server/migrate.mjs";
import { localDir, localAdmin, localEnv, localConfig } from "./fixture.mjs";
if (process.env.WT_LAB_DIR) throw Error("Unset WT_LAB_DIR for local startup");
const dir = path.join(localDir, "data"),
  cmd = process.argv[2] || "start";
fs.mkdirSync(localDir, { recursive: true, mode: 0o700 });
const mysql = process.env.MYSQLD || "mysqld.exe";
const configFile = path.join(localDir, "mysql.json");
const key = () => randomBytes(32).toString("hex");
const running = (port) =>
  new Promise((resolve) => {
    const client = net.connect(port, "127.0.0.1");
    client.once("connect", () => {
      client.destroy();
      resolve(true);
    });
    client.once("error", () => resolve(false));
  });
function daemon(exe, args, file, env) {
  const fd = fs.openSync(path.join(localDir, file), "a");
  const child = spawn(exe, args, {
    env,
    windowsHide: true,
    detached: true,
    stdio: ["ignore", fd, fd],
  });
  fs.closeSync(fd);
  child.unref();
  return child;
}
if (!fs.existsSync(configFile)) {
  if (cmd === "stop") process.exit(0);
  if (fs.existsSync(dir) || (await running(33481)))
    throw Error("Data directory already exists or local port is occupied");
  const init = spawnSync(
    mysql,
    ["--no-defaults", "--initialize-insecure", "--datadir=" + dir, "--console"],
    { windowsHide: true, encoding: "utf8" },
  );
  if (init.status !== 0) throw Error(init.stderr || init.error?.message);
  fs.writeFileSync(
    configFile,
    JSON.stringify({ root: key(), app: key(), port: 33481 }),
    { mode: 0o600, flag: "wx" },
  );
}
const secrets = localConfig(),
  port = secrets.port,
  env = localEnv();
const pidFile = path.join(localDir, "http.pid");
if (cmd === "stop") {
  if (fs.existsSync(pidFile)) {
    const pid = Number(fs.readFileSync(pidFile, "utf8"));
    if (Number.isInteger(pid) && pid > 0) {
      const check = spawnSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          '(Get-CimInstance Win32_Process -Filter "ProcessId = ' +
            pid +
            '").CommandLine',
        ],
        { windowsHide: true, encoding: "utf8" },
      );
      if (check.stdout?.includes(path.resolve("server/start.mjs")))
        process.kill(pid);
    }
  }
  if (await running(port)) {
    const db = localAdmin();
    try {
      const { data } = await first(db, "SELECT @@datadir AS data");
      if (path.resolve(data) !== dir)
        throw Error("Unexpected database directory");
      await db.query("SHUTDOWN");
    } finally {
      await db.end();
    }
  }
  process.exit(0);
}
if (!(await running(port))) {
  const once = path.join(localDir, "bootstrap.sql");
  fs.writeFileSync(
    once,
    "ALTER USER 'root'@'localhost' IDENTIFIED BY '" + secrets.root + "';\n",
    { mode: 0o600 },
  );
  const child = daemon(
    mysql,
    [
      "--no-defaults",
      "--no-monitor",
      "--datadir=" + dir,
      "--bind-address=127.0.0.1",
      "--port=" + port,
      "--mysqlx=0",
      "--init-file=" + once,
      "--console",
    ],
    "database.log",
    process.env,
  );
  for (let i = 0; i < 120 && !(await running(port)); i++) {
    if (child.exitCode !== null) break;
    await wait(250);
  }
  if (!(await running(port)))
    throw Error("MySQL did not start. See .local/database.log");

}
const admin = localAdmin();
try {
  const { data } = await first(admin, "SELECT @@datadir AS data");
  if (path.resolve(data) !== dir) throw Error("Unexpected database directory");
  fs.writeFileSync(path.join(localDir, "bootstrap.sql"), "");
  await admin.query(
    "CREATE DATABASE IF NOT EXISTS welltune_daylight CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
  );
  await admin.query(
    "CREATE USER IF NOT EXISTS 'daylight_app'@'localhost' IDENTIFIED BY ?",
    [secrets.app],
  );
  await admin.query(
    "GRANT SELECT, INSERT, UPDATE, DELETE ON welltune_daylight.* TO 'daylight_app'@'localhost'",
  );
} finally {
  await admin.end();
}
const migrator = openDatabase({
  ...env,
  DB_USER: "root",
  DB_PASS: secrets.root,
});
try {
  await migrate(migrator);
} finally {
  await migrator.end();
}
console.log("Isolated Daylight database ready");
if (cmd !== "setup") {
  if (!fs.existsSync("dist/index.html")) throw Error("Run npm run build first");
  if (await running(env.PORT)) throw Error("Port 4178 is already in use");
  if (cmd === "background") {
    const child = daemon(
      process.execPath,
      [path.resolve("server/start.mjs")],
      "http.log",
      { ...process.env, ...env },
    );
    fs.writeFileSync(pidFile, String(child.pid));
    for (let i = 0; i < 60 && !(await running(env.PORT)); i++) await wait(200);
    if (!(await running(env.PORT))) throw Error("See .local/http.log");
    console.log(env.ORIGIN);
  } else {
    Object.assign(process.env, env);
    await import("../server/start.mjs");
  }
}
