import { argon2, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import compress from "@fastify/compress";
import cookie from "@fastify/cookie";
import rate from "@fastify/rate-limit";
import serve from "@fastify/static";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import Fastify from "fastify";
import postgres from "postgres";
import { z } from "zod";
import { registerBoard } from "./board.ts";
import { config } from "./config.ts";
import { migrate, version } from "./migrations.ts";
import { audit, cleanup } from "./security.ts";

const db = postgres();
const orm = drizzle(db);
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
if (process.env.FILO_MIGRATED !== "1") await migrate(db);
if ((await db`select max(version) v from migrations`)[0].v !== version)
  throw Error("Database migration required");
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
      const user = await current(req.cookies.sid);
      if (user) return `user:${user.id}`;
    }
    return req.ip;
  },
  timeWindow: "1 minute",
  allowList: (req) => req.url.startsWith("/assets/"),
});
await app.register(serve, { root: resolve("apps/web/dist") });
const digest = (token = "") => createHash("sha256").update(token).digest("hex");
function hash(message: string, nonce: Buffer = randomBytes(16)) {
  return new Promise<Buffer>((ok, fail) =>
    argon2(
      "argon2id",
      {
        message,
        nonce,
        memory: 19456,
        passes: 2,
        parallelism: 1,
        tagLength: 32,
      },
      (e, b) => (e ? fail(e) : ok(b)),
    ),
  );
}
function error(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode });
}
app.setErrorHandler((e, req, res) => {
  if (e instanceof z.ZodError)
    return res.code(400).send({ message: e.issues[0].message });
  const failure = e as {
    code?: string;
    statusCode?: number;
    message?: string;
    name?: string;
  };
  if (failure.code === "23505")
    return res.code(409).send({ message: "Already registered or configured." });
  if (!failure.statusCode)
    req.log.error({ code: failure.code, type: failure.name }, "Request failed");
  res
    .code(failure.statusCode || 500)
    .send({ message: failure.statusCode ? failure.message : "Server error" });
});
app.addHook("onRequest", async (req) => {
  if (
    req.method === "POST" &&
    ((req.headers.origin !== origin &&
      req.routeOptions.url !== "/api/v1/agent/work") ||
      !req.headers["content-type"]?.startsWith("application/json"))
  )
    error(403, "Invalid origin or content type");
});
async function current(token?: string) {
  const [user] =
    await db`select id,name,email,role from accounts join sessions on account=id where token=${digest(token)} and expires>now()`;
  return user;
}
const admin = (role: string) => role === "Owner" || role === "Admin";
app.get("/live", { config: { rateLimit: false } }, async () => ({ ok: true }));
app.get("/ready", { config: { rateLimit: false } }, async (_req, res) => {
  try {
    await db`select 1 from migrations limit 1`;
    return { ok: true, version };
  } catch {
    return res.code(503).send({ ok: false });
  }
});
app.get("/health", async () => {
  await orm.execute(sql`select 1`);
  return { ok: true };
});
app.get("/api/v1/session", async (req, res) => {
  res.header("Cache-Control", "no-store");
  const user = await current(req.cookies.sid);
  const [org] = await db`select name from organization`;
  if (!user) return { setup: !org };
  const projects =
    await db`select p.id,p.name,coalesce(m.role,'Lead') role from projects p left join memberships m on m.project=p.id and m.account=${user.id} where ${admin(user.role)} or m.account is not null order by p.name`;
  return { org: org.name, user, projects };
});
const name = z.string().trim().min(1).max(80);
const credentials = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(12).max(256),
});
const loginBudget = app.createRateLimit({
  max: 10,
  timeWindow: 60000,
  keyGenerator: (req) => `login:${digest(credentials.parse(req.body).email)}`,
});
app.post(
  "/api/v1/auth/:mode",
  { config: { rateLimit: { max: 15, timeWindow: 60000 } } },
  async (req, res) => {
    const { mode } = req.params as { mode: string };
    if (mode === "logout") {
      await db`delete from sessions where token=${digest(req.cookies.sid)}`;
      res.clearCookie("sid", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: origin.startsWith("https:"),
      });
      return {};
    }
    const { email, password } = credentials.parse(req.body);
    if (mode === "login") {
      const limit = await loginBudget(req);
      if (!limit.isAllowed && limit.isExceeded)
        error(429, "Too many sign-in attempts. Try again later.");
    }
    const token = randomBytes(32).toString("hex");
    await db.begin(async (tx) => {
      let id: string;
      if (mode === "login") {
        const [u] =
          await tx`select id,password from accounts where email=${email} for share`;
        const [salt, value] = (
          u?.password || "00000000000000000000000000000000:"
        ).split(":");
        const actual = await hash(password, Buffer.from(salt, "hex"));
        if (!u || !timingSafeEqual(actual, Buffer.from(value, "hex")))
          error(401, "Invalid email or password");
        id = u.id;
      } else {
        const data = z
          .object({
            name,
            key: z.string(),
            org: name.optional(),
            project: name.optional(),
          })
          .parse(req.body);
        let project: string, role: string;
        if (mode === "setup") {
          if (!key || data.key !== key) error(403, "Invalid setup key");
          await tx`insert into organization values(1,${name.parse(data.org)})`;
          [{ id: project }] =
            await tx`insert into projects(name) values(${name.parse(data.project)}) returning id`;
          role = "Lead";
        } else if (mode === "join") {
          const [invite] =
            await tx`delete from invites where token=${digest(data.key)} and expires>now() returning *`;
          if (!invite) error(403, "Invalid or expired invitation");
          ({ project, role } = invite);
          await tx`select pg_notify('filo_board',${project}::text)`;
        } else error(404, "Unknown action");
        const salt = randomBytes(16);
        const encoded =
          salt.toString("hex") +
          ":" +
          (await hash(password, salt)).toString("hex");
        [{ id }] =
          await tx`insert into accounts(email,name,password,role) values(${email},${data.name},${encoded},${mode === "setup" ? "Owner" : role === "Admin" ? "Admin" : "Member"}) returning id`;
        await audit(
          tx,
          id,
          mode === "setup" ? "workspace.created" : "member.joined",
          project,
        );
        await tx`insert into memberships values(${id},${project},${role === "Admin" ? "Lead" : role})`;
      }

      await tx`insert into sessions(token,account) values(${digest(token)},${id})`;
    });
    res.setCookie("sid", token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: origin.startsWith("https:"),
      maxAge: 604800,
    });
    return {};
  },
);
app.post("/api/v1/invites", async (req) => {
  const user = await current(req.cookies.sid);
  if (!user || !admin(user.role)) error(403, "Administrator access required");
  const { project, role } = z
    .object({
      project: z.uuid(),
      role: z.enum(["Admin", "Lead", "Member", "Viewer"]),
    })
    .parse(req.body);
  if (role === "Admin" && user.role !== "Owner")
    error(403, "Owner access required");
  if (!(await db`select 1 from projects where id=${project}`).length)
    error(404, "Unknown project");
  const token = randomBytes(32).toString("hex");
  await db.begin(async (tx) => {
    await tx`insert into invites(token,project,role) values(${digest(token)},${project},${role})`;
    await audit(tx, user.id, `invite.${role}`, project);
  });
  return { link: `${origin}/#invite=${token}` };
});
app.get("/api/v1/sessions", async (req) => {
  const user = await current(req.cookies.sid);
  if (!user) error(401, "Sign in again");
  return db`select session_id as id,expires,token=${digest(req.cookies.sid)} as current from sessions where account=${user.id} and expires>now() order by expires desc`;
});
const sessionAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("revoke"), id: z.uuid() }),
  z.strictObject({ action: z.literal("revokeAll") }),
  z.strictObject({
    action: z.literal("password"),
    current: credentials.shape.password,
    password: credentials.shape.password,
  }),
]);
app.post(
  "/api/v1/sessions",
  { config: { rateLimit: { max: 15, timeWindow: 60000 } } },
  async (req, res) => {
    const user = await current(req.cookies.sid);
    if (!user) error(401, "Sign in again");
    const command = sessionAction.parse(req.body);
    const logout = await db.begin(async (tx) => {
      const [account] =
        await tx`select password from accounts where id=${user.id} for update`;
      const [active] =
        await tx`select session_id from sessions where account=${user.id} and token=${digest(req.cookies.sid)} and expires>now()`;
      if (!active) error(401, "Sign in again");
      if (command.action === "password") {
        const [salt, value] = account.password.split(":");
        if (
          !timingSafeEqual(
            await hash(command.current, Buffer.from(salt, "hex")),
            Buffer.from(value, "hex"),
          )
        )
          error(400, "Current password is incorrect.");
        const nonce = randomBytes(16);
        const encoded =
          nonce.toString("hex") +
          ":" +
          (await hash(command.password, nonce)).toString("hex");
        await tx`update accounts set password=${encoded} where id=${user.id}`;
      }
      if (command.action === "revoke") {
        const deleted =
          await tx`delete from sessions where account=${user.id} and session_id=${command.id} returning session_id`;
        if (!deleted.length) error(404, "Session unavailable.");
      } else await tx`delete from sessions where account=${user.id}`;
      await audit(tx, user.id, `session.${command.action}`);
      return command.action !== "revoke" || active.session_id === command.id;
    });
    if (logout)
      res.clearCookie("sid", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: origin.startsWith("https:"),
      });
    return { logout };
  },
);
await registerBoard(app, db, current, origin);
const cleanupTimer = setInterval(() => {
  void cleanup(db).catch(() => app.log.error("Session cleanup failed"));
}, 600000).unref();
app.addHook("preClose", async () => {
  clearInterval(cleanupTimer);
});
await app.listen({ host: "0.0.0.0", port: 3000 });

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
