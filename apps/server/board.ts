import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import {
  acknowledged,
  burnQuery,
  membership,
  newProject,
  planningCommand,
} from "../../packages/contracts/api.ts";
import {
  type Authorization,
  admin,
  checkSession,
  checkWriter,
  digest,
  lockManagement,
} from "./access.ts";
import { customize } from "./customize.ts";
import { fail } from "./errors.ts";
import { registerManagement } from "./manage.ts";
import { plan } from "./planning.ts";
import type { ProjectRow } from "./projectQueries.ts";
import { registerRealtime } from "./realtime.ts";
import { receipt } from "./receipts.ts";
import { audit } from "./security.ts";
import { projectActivity, snapshot } from "./snapshot.ts";
import { mutateTask } from "./tasks.ts";

export async function registerBoard(
  app: FastifyInstance,
  db: postgres.Sql,
  auth: Authorization,
  origin: string,
) {
  const route = "/api/v1/projects/:id";
  const { access, current } = auth;
  registerManagement(app, db, auth, `${route}/access`);
  await registerRealtime(app, db, auth, origin, route);
  app.get(
    route,
    { config: { rateLimit: { max: 600, timeWindow: 60000 } } },
    async (req) => {
      const context = await access(req.params, req);
      return {
        ...(await snapshot(db, context, req.query)),
        projectRole: context.role,
      };
    },
  );
  app.get(`${route}/activity`, async (req) =>
    projectActivity(db, await access(req.params, req), req.query),
  );
  app.get(`${route}/burn`, async (req) => {
    const { id } = await access(req.params, req);
    const { sprint, before } = burnQuery.parse(req.query);
    const rows =
      await db`select b.id,b.recorded::text,b.remaining from burn b join sprints s on s.id=b.sprint where s.project=${id} and b.sprint=${sprint} ${before ? db`and b.id<${before}` : db``} order by b.id desc limit 101`;
    const entries = rows.slice(0, 100).reverse();
    return { entries, before: rows.length > 100 ? entries[0].id : undefined };
  });
  app.post("/api/v1/projects", async (req) => {
    const user = await current(req);
    if (!user || !admin(user.role)) fail(403, "administratorRequired");
    const { name, code } = newProject.parse(req.body);
    return db.begin(async (tx) => {
      await checkSession(tx, user, digest(req.cookies.sid));
      return (
        await tx`insert into projects(name,code) values(${name},${code}) returning id`
      )[0];
    });
  });
  app.post(`${route}/members`, async (req) => {
    const context = await access(req.params, req);
    if (!context.manage) fail(403, "administratorRequired");
    const { id, user, sessionHash } = context;
    const { email, role } = membership.parse(req.body);
    await db.begin(async (tx) => {
      await lockManagement(tx, id, user, sessionHash);
      const [account] =
        await tx`select id from accounts where email=${email} and role='Member'`;
      if (!account) fail(404, "noRegularAccount");
      const result =
        await tx`insert into memberships values(${account.id},${id},${role}) on conflict do nothing returning account`;
      if (!result.length) fail(409, "alreadyMember");
      await audit(tx, user.id, `member.${role}`, id, account.id);
      await tx`select pg_notify('filo_board',${`access:${account.id}`})`;
      await tx`select pg_notify('filo_board',${id})`;
    });
    return { ok: true };
  });
  for (const endpoint of ["planning", "settings"])
    app.post(`${route}/${endpoint}`, async (req) => {
      const { id, user, lead, sessionHash } = await access(
        req.params,
        req.cookies.sid,
        true,
      );
      if (!lead) fail(403, "planningLeadRequired");
      return db.begin(async (tx) => {
        const [project] = await tx<
          ProjectRow[]
        >`select * from projects where id=${id} for update`;
        if (!project) fail(404, "projectNotFound");
        await checkSession(tx, user, sessionHash);
        await checkWriter(tx, id, user, true);
        if (endpoint === "settings")
          await customize(tx, id, user.id, project, req.body);
        else {
          const command = planningCommand.parse(req.body);
          const operation =
            command.type === "plan"
              ? await receipt(
                  tx,
                  id,
                  user.id,
                  req.headers["idempotency-key"],
                  command,
                  acknowledged,
                )
              : undefined;
          if (operation?.result) return operation.result;
          await plan(tx, project, user.id, command);
          await operation?.save({ ok: true });
        }

        await tx`select pg_notify('filo_board',${id})`;
        return { ok: true };
      });
    });
  app.post(route, async (req) =>
    mutateTask(
      db,
      await access(req.params, req.cookies.sid, true),
      req.body,
      req.headers["idempotency-key"],
    ),
  );
}
