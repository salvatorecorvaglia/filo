import { resolve } from "node:path";
import compress from "@fastify/compress";
import cookie from "@fastify/cookie";
import rate from "@fastify/rate-limit";
import serve from "@fastify/static";
import Fastify from "fastify";
import type postgres from "postgres";
import { authorization, digest } from "./access.ts";
import { registerAuth } from "./auth.ts";
import { registerBoard } from "./board.ts";
import { config } from "./config.ts";
import { fail, registerErrors } from "./errors.ts";
import { externalAPI } from "./external.ts";
import { schemaCurrent, version } from "./migrations.ts";

export async function buildApp(db: postgres.Sql) {
  const auth = authorization(db);
  const { current } = auth;
  const app = Fastify({
    trustProxy: config.proxies.length ? config.proxies : false,
    logger: {
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        'res.headers["set-cookie"]',
      ],
    },
    requestTimeout: 30000,
    bodyLimit: 524288,
  });
  const { origin, setupKey: key } = config;
  app.addHook("onSend", async (req, res, payload) => {
    res.header(
      "Content-Security-Policy",
      "default-src 'self'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src 'self' data:; connect-src 'self' " +
        origin.replace(/^http/, "ws"),
    );
    res
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (req.url.startsWith("/assets/") && res.statusCode === 200)
      res.header("Cache-Control", "public,max-age=31536000,immutable");
    if (req.url.startsWith("/api/")) res.header("Cache-Control", "no-store");
    if (origin.startsWith("https:"))
      res.header("Strict-Transport-Security", "max-age=31536000");
    return payload;
  });
  await app.register(compress, {
    globalDecompression: false,
    encodings: ["gzip"],
    threshold: 1024,
  });
  if (!(await db`select id from organization`).length && !key)
    throw Error(
      "Set SETUP_KEY before creating a workspace. Run sh scripts/init.sh.",
    );
  await app.register(cookie);
  await app.register(rate, {
    max: 120,
    // Team members behind one proxy should have independent API budgets.
    async keyGenerator(req) {
      const route = req.routeOptions.url;
      if (route === "/api/v1/agent/work") {
        const token = req.headers.authorization?.match(
          /^Bearer ([0-9a-f]{64})$/,
        )?.[1];
        if (token) {
          const [agent] =
            await db`select id from agents where enabled and (token_expires is null or token_expires>now()) and token_hash=${digest(token)}`;
          if (agent) return `agent:${agent.id}`;
        }
      } else if (
        route?.startsWith("/api/v1/") &&
        !route.startsWith("/api/v1/auth/") &&
        req.cookies.sid
      ) {
        const user = await current(req);
        if (user) return `user:${user.id}`;
      }
      return req.ip;
    },
    timeWindow: "1 minute",
    allowList: (req) => req.url.startsWith("/assets/"),
  });
  await app.register(serve, { root: resolve("apps/web/dist") });
  registerErrors(app);
  app.addHook("onRequest", async (req) => {
    if (
      req.method === "POST" &&
      ((req.headers.origin !== origin &&
        req.routeOptions.url !== "/api/v1/agent/work") ||
        req.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !==
          "application/json")
    )
      fail(403, "invalidOriginContentType");
  });
  app.get("/live", { config: { rateLimit: false } }, async () => ({
    ok: true,
  }));
  app.get("/ready", { config: { rateLimit: false } }, async (_req, res) => {
    try {
      if (!(await schemaCurrent(db))) return res.code(503).send({ ok: false });
      return { ok: true, version };
    } catch {
      return res.code(503).send({ ok: false });
    }
  });
  app.get("/health", async () => {
    await db`select 1`;
    return { ok: true };
  });

  registerAuth(app, db, auth);
  externalAPI(app, db);
  await registerBoard(app, db, auth, origin);
  return app;
}
