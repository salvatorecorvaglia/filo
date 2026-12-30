import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import {
  credentials,
  invitation,
  name,
  registration,
  sessionAction,
} from "../../packages/contracts/api.ts";
import { type Authorization, admin, digest } from "./access.ts";
import { config } from "./config.ts";
import { fail as error } from "./errors.ts";
import { audit } from "./security.ts";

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

export function registerAuth(
  app: FastifyInstance,
  db: postgres.Sql,
  { current }: Authorization,
) {
  const { origin, setupKey: key } = config;
  app.get("/api/v1/session", async (req, res) => {
    res.header("Cache-Control", "no-store");
    const user = await current(req.cookies.sid);
    const [org] = await db`select name from organization`;
    if (!user) return { setup: !org };
    const projects =
      await db`select p.id,p.name,coalesce(m.role,'Lead') role from projects p left join memberships m on m.project=p.id and m.account=${user.id} where ${admin(user.role)} or m.account is not null order by p.name`;
    return { org: org.name, user, projects };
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
          const data = registration.parse(req.body);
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
    const { project, role } = invitation.parse(req.body);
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
    return db`select session_id as id,expires::text,token=${digest(req.cookies.sid)} as current from sessions where account=${user.id} and expires>now() order by sessions.expires desc`;
  });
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
}
