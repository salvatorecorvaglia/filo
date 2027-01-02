import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createServer } from "vite";

const run = (command, args, env = process.env) =>
  execFileSync(command, args, { stdio: "inherit", env });

run("sh", ["scripts/init.sh", "--dev"]);
const { DB_PASSWORD, APP_DB_PASSWORD, SETUP_KEY } = parseEnv(
  readFileSync(".env.dev", "utf8"),
);
if (!DB_PASSWORD || !APP_DB_PASSWORD || !SETUP_KEY)
  throw Error("Missing development credentials");
const devEnv = {
  ...process.env,
  DB_PASSWORD,
  APP_DB_PASSWORD,
  SETUP_KEY,
  PGDATABASE: "postgres",
  TRUSTED_PROXIES: "",
  COMPOSE_DISABLE_ENV_FILE: "1",
};

run(
  "docker",
  [
    "compose",
    "-p",
    "filo-dev",
    "-f",
    "compose.dev.yaml",
    "up",
    "-d",
    "--wait",
    "db",
  ],
  devEnv,
);

const host = "127.0.0.1";
const port = 5173;
const target = "http://127.0.0.1:3001";
const env = {
  ...devEnv,
  PGHOST: host,
  PGPORT: "55432",
  PGDATABASE: "postgres",
  PUBLIC_URL: `http://${host}:${port}`,
};
run(process.execPath, ["apps/server/migrate.ts"], {
  ...env,
  PGUSER: "postgres",
  PGPASSWORD: env.DB_PASSWORD,
});

const web = await createServer({
  root: "apps/web",
  server: {
    host,
    port,
    strictPort: true,
    proxy: {
      "/api/": { target, ws: true },
      "/ready": target,
      "/health": target,
      "/live": target,
    },
  },
});
await web.listen();
const api = spawn(process.execPath, ["--watch", "apps/server/main.ts"], {
  stdio: "inherit",
  env: {
    ...env,
    DB_PASSWORD: undefined,
    PGUSER: "filo_runtime",
    PGPASSWORD: env.APP_DB_PASSWORD,
    FILO_MIGRATED: "1",
    FILO_DEV: "1",
  },
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => api.kill(signal));
}
api.once("exit", async (code) => {
  process.exitCode = code ?? 0;
  await web.close();
});
web.printUrls();
console.log(
  "\nOpen http://127.0.0.1:5173 — use 127.0.0.1, not localhost (the dev server listens on IPv4 loopback only).\n",
);
