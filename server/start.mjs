import { openDatabase } from "./db.mjs";
import { ready } from "./migrate.mjs";
import { createApp } from "./app.mjs";
const db = openDatabase();
try {
  await ready(db);
} catch (e) {
  await db.end();
  throw e;
}
const server = createApp(db, process.env).listen(
  Number(process.env.PORT || 4178),
  process.env.COMPOSE_LOCAL === "1" ? "0.0.0.0" : "127.0.0.1",
  () => console.log("WellTune ready at " + process.env.ORIGIN),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close(() => db.end()));
