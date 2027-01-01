import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import {
  credentials,
  name,
  registration,
} from "../../packages/contracts/api.ts";
import { type Authorization, admin, digest } from "./access.ts";
import { config } from "./config.ts";
import { fail } from "./errors.ts";
import { registerInvitations } from "./invitations.ts";
import { encodePassword, verifyPassword } from "./password.ts";
import { audit } from "./security.ts";
import { sessionDevice } from "./sessionDevice.ts";
import { registerSessions } from "./sessions.ts";

export function registerAuth(
  app: FastifyInstance,
  db: postgres.Sql,
  auth: Authorization,
) {
  const { current } = auth;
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
        await db`with removed as (delete from sessions where token=${digest(req.cookies.sid)} returning account)
 select pg_notify('filo_board','access:'||account::text) from removed`;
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
        if (!limit.isAllowed && limit.isExceeded) fail(429, "tooManySignIn");
      }
      const token = randomBytes(32).toString("hex");
      await db.begin(async (tx) => {
        let id: string;
        if (mode === "login") {
          const [u] =
            await tx`select id,password from accounts where email=${email} for share`;
          const valid = await verifyPassword(password, u?.password);
          if (!u || !valid) fail(401, "invalidEmailPassword");
          id = u.id;
        } else {
          const data = registration.parse(req.body);
          let project: string, role: string;
          if (mode === "setup") {
            if (!key || data.key !== key) fail(403, "invalidSetupKey");
            await tx`insert into organization values(1,${name.parse(data.org)})`;
            [{ id: project }] =
              await tx`insert into projects(name) values(${name.parse(data.project)}) returning id`;
            role = "Lead";
          } else if (mode === "join") {
            const [invite] =
              await tx`delete from invites where token=${digest(data.key)} and expires>now() returning *`;
            if (!invite) fail(403, "invalidInvitation");
            ({ project, role } = invite);
            await tx`select pg_notify('filo_board',${project}::text)`;
          } else fail(404, "unknownAction");
          const encoded = await encodePassword(password);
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

        await tx`insert into sessions(token,account,device) values(${digest(token)},${id},${sessionDevice(req.headers["user-agent"])})`;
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
  registerInvitations(app, db, auth, origin);
  registerSessions(app, db, auth, origin);
}
