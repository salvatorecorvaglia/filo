import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import { z } from "zod";
import { membership, newProject } from "../../packages/contracts/api.ts";
import { manifest } from "../../packages/contracts/extensions.ts";
import { type Authorization, admin } from "./access.ts";
import { agentCommand } from "./agents.ts";
import { customize } from "./customize.ts";
import { fail } from "./errors.ts";
import { extensions } from "./extensions.ts";
import { plan, recordBurn } from "./planning.ts";
import { registerRealtime } from "./realtime.ts";
import { audit } from "./security.ts";
import { snapshot } from "./snapshot.ts";
import { mutateTask } from "./tasks.ts";

export async function registerBoard(
  app: FastifyInstance,
  db: postgres.Sql,
  auth: Authorization,
  origin: string,
) {
  app.get("/api/v1/extensions/schema", async () => z.toJSONSchema(manifest));
  const route = "/api/v1/projects/:id";
  const { access, current } = auth;
  await registerRealtime(app, db, auth, origin, route);
  app.get(
    route,
    { config: { rateLimit: { max: 600, timeWindow: 60000 } } },
    async (req) => {
      return snapshot(db, await access(req.params, req.cookies.sid), req.query);
    },
  );
  app.post("/api/v1/projects", async (req) => {
    const user = await current(req.cookies.sid);
    if (!user || !admin(user.role)) fail(403, "Administrator access required");
    const { name, code } = newProject.parse(req.body);
    return (
      await db`insert into projects(name,code) values(${name},${code}) returning id`
    )[0];
  });
  app.post(`${route}/members`, async (req) => {
    const { id, user } = await access(req.params, req.cookies.sid);
    if (!admin(user.role)) fail(403, "Administrator access required");
    const { email, role } = membership.parse(req.body);
    await db.begin(async (tx) => {
      const [account] =
        await tx`select id from accounts where email=${email} and role='Member'`;
      if (!account)
        fail(
          404,
          "No regular account found. Administrators already have access.",
        );
      const result =
        await tx`insert into memberships values(${account.id},${id},${role}) on conflict do nothing returning account`;
      if (!result.length) fail(409, "Already a project member");
      await audit(tx, user.id, `member.${role}`, id, account.id);
      await tx`select pg_notify('filo_board',${id})`;
    });
    return { ok: true };
  });
  for (const endpoint of ["planning", "settings", "extensions"])
    app.post(`${route}/${endpoint}`, async (req) => {
      const { id, user, lead } = await access(
        req.params,
        req.cookies.sid,
        true,
      );
      if (!lead) fail(403, "Project lead required");
      return db.begin(async (tx) => {
        const [project] =
          await tx`select * from projects where id=${id} for update`;
        if (!project) fail(404, "Project not found");
        if (endpoint === "extensions")
          return extensions(tx, id, user.id, project, req.body);
        if (endpoint === "settings")
          await customize(tx, id, user.id, project, req.body);
        else await plan(tx, project, user.id, req.body);
        await recordBurn(tx, id);
        await tx`select pg_notify('filo_board',${id})`;
        return { ok: true };
      });
    });
  app.post(`${route}/agents`, async (req) => {
    const project = await access(req.params, req.cookies.sid, true);
    return agentCommand(db, project, req.body);
  });
  app.post(route, async (req) =>
    mutateTask(db, await access(req.params, req.cookies.sid, true), req.body),
  );
}
