import postgres from "postgres";
import { buildApp } from "./app.ts";
import { migrate, schemaCurrent } from "./migrations.ts";
import { cleanup } from "./security.ts";
import { startWorker } from "./worker.ts";

const db = postgres();
if (process.env.FILO_MIGRATED !== "1") await migrate(db);
if (!(await schemaCurrent(db))) throw Error("Database migration required");

const app = await buildApp(db);
const stopWorker = await startWorker(db);
app.addHook("preClose", stopWorker);
const cleanupTimer = setInterval(() => {
  void cleanup(db).catch(() => app.log.error("Session cleanup failed"));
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
