import { harness } from "./http.mjs";
import { first, query } from "../server/db.mjs";
import { weekSQL } from "../server/records.mjs";
import { catalog } from "../server/catalog.mjs";
import { writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import assert from "node:assert/strict";
const result = {
  node: process.version,
  cpu: cpus()[0].model,
  ram: totalmem(),
  api: [],
  sql: [],
  writes: [],
  started: new Date(),
};
const h = await harness(true),
  c = h.owner;
const save = () =>
  writeFileSync("evidence/reproduction.json", JSON.stringify(result, null, 2));
function stats(times, ms) {
  const sorted = [...times].sort((a, b) => a - b),
    p = (q) => +sorted[Math.ceil(q * times.length) - 1].toFixed(3);
  return {
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    rps: Math.round((times.length * 1000) / ms),
    ms,
    times,
  };
}
async function bulk(table, columns, count, make) {
  for (let i = 0; i < count; i += 500)
    await c.query("INSERT INTO " + table + "(" + columns + ") VALUES ?", [
      Array.from({ length: Math.min(500, count - i) }, (_, j) => make(i + j)),
    ]);
}
try {
  result.db = await first(c, "SELECT VERSION() AS version");
  await bulk("accounts", "id,handle", 1000, (i) => [1000 + i, "fixture" + i]);
  await bulk(
    "routines",
    "id,owner_id,title,goal,cover,description,seconds,step_count,shared",
    10000,
    (i) => [
      100 + i,
      1000 + (i % 1000),
      "Pause " + i,
      "Energy",
      1,
      "Synthetic",
      300,
      5,
      i % 3 === 0,
    ],
  );
  await bulk(
    "steps",
    "routine_id,ordinal,title,instruction,seconds",
    50000,
    (i) => [100 + Math.floor(i / 5), i % 5, "Step " + i, "Pause", 60],
  );
  const snapshot = JSON.stringify(catalog[0]);
  await bulk(
    "practices",
    "id,account_id,snapshot,local_day,finished_at,seconds",
    100000,
    (i) => {
      const day = new Date(Date.UTC(2026, 0, 1, (i % 180) * 24))
        .toISOString()
        .slice(0, 10);
      return [
        String(i),
        i < 5000 ? 1000 : 1001 + (i % 999),
        snapshot,
        day,
        day,
        180,
      ];
    },
  );
  await c.query("ANALYZE TABLE practices");
  const args = [1000, "2026-02-02", "2026-02-09"];
  const sql = [
    weekSQL.replace(
      "FROM practices",
      "FROM practices IGNORE INDEX (weekly_history)",
    ),
    weekSQL,
  ];
  result.plans = await Promise.all(
    sql.map((s) => query(c, "EXPLAIN " + s, args)),
  );
  const rows = await query(c, sql[0], args);
  assert.deepEqual(rows, await query(c, sql[1], args));
  result.rowCount = rows.length;
  for (let trial = -1; trial < 5; trial++)
    for (const variant of trial % 2 ? [1, 0] : [0, 1]) {
      const times = [],
        start = performance.now();
      for (let i = 0; i < 20; i++) {
        const now = performance.now(),
          r = await query(c, sql[variant], args);
        times.push(performance.now() - now);
        assert.equal(r.length, rows.length);
      }
      result.sql.push({
        trial,
        variant,
        ...stats(times, performance.now() - start),
      });
      save();
    }
  const clients = [];
  for (let i = 0; i < 5; i++) {
    const client = h.client();
    assert.equal((await client.request("demo", { zone: "UTC" })).status, 200);
    assert.equal((await client.request("state")).status, 200);
    clients.push(client);
  }
  for (let trial = -1; trial < 5; trial++)
    for (const concurrency of trial % 2 ? [5, 1] : [1, 5]) {
      const times = [],
        start = performance.now();
      await Promise.all(
        clients.slice(0, concurrency).map(async (cl) => {
          for (let i = 0; i < 25 / concurrency; i++) {
            const now = performance.now(),
              r = await cl.request("routines/1");
            times.push(performance.now() - now);
            assert.equal(r.data.steps.length, 3);
          }
        }),
      );
      result.api.push({
        trial,
        concurrency,
        ...stats(times, performance.now() - start),
      });
      save();
    }
  for (const client of clients) {
    const r = await client.request("practices/1", {});
    client.key = r.data.key;
  }
  const now = performance.now();
  result.writes = await Promise.all(
    clients.flatMap((cl) =>
      [0, 1].map(
        async () =>
          (
            await cl.request(
              "practices/" + cl.key,
              { seconds: 50, mood: null, note: "" },
              "PUT",
            )
          ).status,
      ),
    ),
  );
  result.writeMs = performance.now() - now;
  result.saved = (
    await first(c, "SELECT COUNT(*) n FROM practices WHERE seconds=50")
  ).n;
  assert.equal(result.saved, 5);
  for (const group of ["api", "sql"])
    console.log(
      group,
      result[group].map((x) => [
        x.trial,
        x.variant ?? x.concurrency,
        x.p50,
        x.p95,
        x.rps,
      ]),
    );
  console.log(result.saved, result.writeMs);
} catch (e) {
  result.error = e.message;
  throw e;
} finally {
  save();
  await h.close();
}
