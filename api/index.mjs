import { createApp } from "../server/app.mjs";
import { openDatabase } from "../server/db.mjs";
// One shared, bounded pool per warm function instance. Migrations run separately.
const pool = openDatabase(process.env);
export default createApp(pool, process.env);
