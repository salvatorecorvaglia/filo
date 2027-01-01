import { isIP } from "node:net";

function origins(raw: string) {
  const u = new URL(raw);
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== "/"
  )
    throw Error("Expected an HTTP(S) origin");
  return u.origin;
}
const list = (s = "") =>
  s
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
function integer(
  value: string | undefined,
  name: string,
  fallback: number,
  max: number,
) {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max)
    throw Error(`${name} must be an integer between 1 and ${max}`);
  return Number(value);
}
export function readConfig(env: NodeJS.ProcessEnv) {
  const proxies = list(env.TRUSTED_PROXIES);
  for (const entry of proxies) {
    const [ip, bits, ...rest] = entry.split("/");
    const family = isIP(ip);
    if (
      !family ||
      rest.length ||
      (bits !== undefined &&
        (!/^\d+$/.test(bits) ||
          Number(bits) < 1 ||
          Number(bits) > (family === 4 ? 32 : 128)))
    )
      throw Error("TRUSTED_PROXIES requires explicit addresses or CIDRs");
  }
  const statement = integer(
    env.DB_STATEMENT_TIMEOUT_MS,
    "DB_STATEMENT_TIMEOUT_MS",
    12000,
    2147483647,
  );
  const lock = integer(
    env.DB_LOCK_TIMEOUT_MS,
    "DB_LOCK_TIMEOUT_MS",
    3000,
    2147483647,
  );
  if (lock >= statement)
    throw Error("DB_LOCK_TIMEOUT_MS must be below DB_STATEMENT_TIMEOUT_MS");
  return {
    database: {
      max: integer(env.DB_POOL_MAX, "DB_POOL_MAX", 10, 1000),
      connection: { statement_timeout: statement, lock_timeout: lock },
    },
    origin: origins(env.PUBLIC_URL ?? "http://localhost:3000"),
    proxies,
    setupKey: env.SETUP_KEY,
  };
}
export const config = readConfig(process.env);
