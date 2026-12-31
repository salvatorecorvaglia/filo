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
  return {
    origin: origins(env.PUBLIC_URL ?? "http://localhost:3000"),
    proxies,
    setupKey: env.SETUP_KEY,
  };
}
export const config = readConfig(process.env);
