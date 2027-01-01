import postgres from "postgres";
import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { migrate, schemaCurrent } from "./migrations.ts";
import { cleanup } from "./security.ts";

if (process.env.FILO_MIGRATED !== "1") {
  const migrations = postgres({ max: 1 });
  try {
    await migrate(migrations);
  } finally {
    await migrations.end();
  }
}
const db = postgres(config.database);
if (!(await schemaCurrent(db))) throw Error("Database migration required");

const app = await buildApp(db);
let cleaning = false;
const cleanupTimer = setInterval(async () => {
  if (cleaning) return;
  cleaning = true;
  try {
    await cleanup(db);
  } catch {
    app.log.error("Session cleanup failed");
  } finally {
    cleaning = false;
  }
}, 600000).unref();
app.addHook("preClose", async () => {
  clearInterval(cleanupTimer);
});
await app.listen(
  process.env.FILO_DEV === "1"
    ? { host: "127.0.0.1", port: 3001 }
    : { host: "0.0.0.0", port: 3000 },
);

async function shutdown() {
  const deadline = setTimeout(() => process.exit(1), 9000);
  deadline.unref();
  for (const client of app.websocketServer.clients)
    client.close(1001, "Server restarting");
  await app.close();
  await db.end({ timeout: 4 });
  process.exit(0);
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
