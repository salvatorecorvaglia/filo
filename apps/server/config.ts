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
  const masterKey = env.FILO_MASTER_KEY;
  if (masterKey && !/^[a-f0-9]{64}$/i.test(masterKey))
    throw Error("Invalid FILO_MASTER_KEY");
  const tokenDays = Number(env.AGENT_TOKEN_DAYS || 0);
  if (!Number.isInteger(tokenDays) || tokenDays < 0 || tokenDays > 3650)
    throw Error("Invalid AGENT_TOKEN_DAYS");
  const httpProviders = list(env.HTTP_PROVIDER_ORIGINS).map(origins);
  if (httpProviders.some((v) => !v.startsWith("http:")))
    throw Error("HTTP_PROVIDER_ORIGINS only accepts HTTP origins");
  return {
    origin: origins(env.PUBLIC_URL ?? "http://localhost:3000"),
    proxies,
    masterKey,
    tokenDays,
    httpProviders,
    setupKey: env.SETUP_KEY,
  };
}
export const config = readConfig(process.env);
export function providerAllowed(
  endpoint: string,
  allowed = config.httpProviders,
) {
  if (!URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return (
    url.protocol === "https:" ||
    (url.protocol === "http:" && allowed.includes(url.origin))
  );
}
