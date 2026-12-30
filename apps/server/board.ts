import websocket from "@fastify/websocket";
import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import { z } from "zod";
import { allowed } from "../config.ts";
import { manifest } from "../extensions.ts";
import { fields, updates } from "../tasks.ts";
import { agentCommand, assigned, externalAPI, startWorker } from "./agents.ts";
import { configOf, customize, validateValues } from "./customize.ts";
import { extensions } from "./extensions.ts";
import { plan, recordBurn } from "./planning.ts";

const target = z.object({
  num: z.int().positive(),
  version: z.int().positive(),
});
const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create"), fields }),
  target.extend({ type: z.literal("edit"), fields: updates }),
  target.extend({
    type: z.literal("move"),
    status: z.string(),
    before: z.int().positive().nullable(),
  }),
  z.object({
    type: z.literal("comment"),
    num: z.int().positive(),
    text: z.string().trim().min(1).max(2000),
  }),
]);
function fail(statusCode: number, message: string): never {
  throw Object.assign(Error(message), { statusCode });
}
export async function registerBoard(
  app: FastifyInstance,
  db: postgres.Sql,
  current: (token?: string) => Promise<postgres.Row | undefined>,
  origin: string,
) {
  await app.register(websocket, { options: { maxPayload: 4096 } });
  externalAPI(app, db);
  startWorker(db);
  app.get("/api/v1/extensions/schema", async () => z.toJSONSchema(manifest));
  const route = "/api/v1/projects/:id";
  async function access(params: unknown, token?: string, write = false) {
    const user = await current(token);
    if (!user) fail(401, "Sign in again");
    const { id } = z.object({ id: z.uuid() }).parse(params);
    if (!["Owner", "Admin"].includes(user.role)) {
      const [member] =
        await db`select role from memberships where project=${id} and account=${user.id}`;
      if (!member || (write && member.role === "Viewer"))
        fail(403, "Access denied");
    }
    return { id, user };
  }
  const listeners = new Map<string, Set<() => void>>();
  await db.listen(
    "filo_board",
    (id) => {
      listeners.get(id)?.forEach((send) => {
        send();
      });
    },
    () => {
      listeners.forEach((set) => {
        set.forEach((send) => {
          send();
        });
      });
    },
  );
  app.get(
    `${route}/live`,
    {
      websocket: true,
      preValidation: async (req) => {
        if (req.headers.origin !== origin) fail(403, "Invalid origin");
        await access(req.params, req.cookies.sid);
      },
    },
    (socket, req) => {
      const { id } = req.params as { id: string };
      const group = listeners.get(id) ?? new Set();
      listeners.set(id, group);
      const send = () => {
        if (socket.readyState === 1) socket.send("refresh");
      };
      let alive = true;
      socket.on("pong", () => {
        alive = true;
      });
      socket.on("message", () => socket.close(1008));
      socket.on("error", () => socket.terminate());
      group.add(send);
      send();
      const timer = setInterval(async () => {
        try {
          if (!alive) {
            socket.terminate();
            return;
          }
          alive = false;
          await access(req.params, req.cookies.sid);
          socket.ping();
        } catch {
          socket.close();
        }
      }, 30000);
      socket.on("close", () => {
        clearInterval(timer);
        group.delete(send);
        if (!group.size) listeners.delete(id);
      });
    },
  );
  app.get(
    route,
    { config: { rateLimit: { max: 600, timeWindow: 60000 } } },
    async (req, res) => {
      const { id, user } = await access(req.params, req.cookies.sid);
      res.header("Cache-Control", "no-store");
      const { view, task } = z
        .object({
          view: z.enum(["board", "planning"]).optional(),
          task: z.coerce.number().int().positive().max(2147483647).optional(),
        })
        .parse(req.query);
      return db.begin("isolation level repeatable read", async (tx) => {
        const [project] =
          await tx`select settings,revision,doing,review,coalesce(code,'FIL') code from projects where id=${id}`;
        if (!project) fail(404, "Project not found");
        const people =
          await tx`select id,name from accounts where role in ('Owner','Admin') or id in(select account from memberships where project=${id} and role!='Viewer') order by name`;
        const tasks =
          await tx`select t.*,to_char(due,'YYYY-MM-DD') as due_text from tasks t where project=${id} order by position,num`;
        const activity =
          view && !task
            ? []
            : await tx`select a.id,num,name,created,kind,body from activity a join accounts u on actor=u.id where project=${id} ${task ? tx`and num=${task}` : tx``} order by a.id desc`;
        const comments = view
          ? await tx`select num,count(*)::int total from activity where project=${id} and kind='comment' group by num`
          : [];
        const counts = new Map(comments.map((c) => [c.num, c.total]));
        const history = view
          ? tx`and (r.num=${task ?? null} or (r.sprint is not null and ${view === "planning"}) or (r.num is not null and r.state in ('queued','working','review')))`
          : tx``;
        const output = view
          ? tx`case when r.num=${task ?? null} or r.sprint is not null then r.output end as output`
          : tx`r.output`;
        return {
          ...project,
          admin: ["Admin", "Owner"].includes(user.role),
          paused: (await tx`select paused from organization`)[0].paused,
          provider: (
            await tx`select endpoint,model,retries,timeout,workers,secret is not null as has_key from providers where project=${id}`
          )[0],
          agents:
            await tx`select id,name,specialty,mode,instructions,enabled,trigger_mode from agents where project=${id} order by name`,
          runs: await tx`select r.id,agent,sprint,num,state,version,${output},error,attempts,tokens,created,request.name as requested_by,decision.name as reviewed_by from runs r join accounts request on request.id=r.requester left join accounts decision on decision.id=r.reviewer where project=${id} ${history} order by created desc`,
          installed:
            (req.query as { library?: string }).library === "1"
              ? (
                  await tx`select manifest from extensions where project=${id} order by installed_at desc`
                ).map((r) => r.manifest)
              : [],
          settings: configOf(project),
          sprints:
            await tx`select id,name,goal,starts::text,ends::text,capacity,state,committed,delivered from sprints where project=${id} order by starts,id`,
          burn:
            view === "board"
              ? []
              : await tx`select sprint,recorded,remaining from burn join sprints s on s.id=sprint where s.project=${id} order by burn.id`,
          flow:
            view === "board"
              ? { throughput: 0, hours: null }
              : (
                  await tx`select count(*)::int throughput,avg(extract(epoch from done_at-started_at)/3600)::float8 hours from tasks where project=${id} and done_at>=now()-interval '30 days'`
                )[0],
          people,
          tasks: tasks.map((t) => ({
            ...t,
            due: t.due_text,
            comments: counts.get(t.num) ?? 0,
          })),
          activity,
        };
      });
    },
  );
  app.post("/api/v1/projects", async (req) => {
    const user = await current(req.cookies.sid);
    if (!user || !["Owner", "Admin"].includes(user.role))
      fail(403, "Administrator access required");
    const { name, code } = z
      .object({
        name: z.string().trim().min(1).max(80),
        code: z
          .string()
          .toUpperCase()
          .regex(/^[A-Z][A-Z0-9]{1,7}$/)
          .refine((v) => v !== "FIL", "FIL is reserved"),
      })
      .parse(req.body);
    return (
      await db`insert into projects(name,code) values(${name},${code}) returning id`
    )[0];
  });
  app.post(`${route}/members`, async (req) => {
    const { id, user } = await access(req.params, req.cookies.sid);
    if (!["Owner", "Admin"].includes(user.role))
      fail(403, "Administrator access required");
    const { email, role } = z
      .object({
        email: z.email().toLowerCase(),
        role: z.enum(["Lead", "Member", "Viewer"]),
      })
      .parse(req.body);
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
      await tx`select pg_notify('filo_board',${id})`;
    });
    return { ok: true };
  });
  for (const endpoint of ["planning", "settings", "extensions"])
    app.post(`${route}/${endpoint}`, async (req) => {
      const { id, user } = await access(req.params, req.cookies.sid, true);
      if (
        !["Owner", "Admin"].includes(user.role) &&
        !(
          await db`select 1 from memberships where project=${id} and account=${user.id} and role='Lead'`
        ).length
      )
        fail(403, "Project lead required");
      return db.begin(async (tx) => {
        const [project] =
          await tx`select * from projects where id=${id} for update`;
        if (!project) fail(404, "Project not found");
        if (endpoint === "extensions")
          return extensions(tx, id, user.id, project, req.body);
        if (endpoint === "settings")
          await customize(tx, id, user.id, project, req.body);
        else await plan(tx, id, user.id, req.body);
        await recordBurn(tx, id);
        await tx`select pg_notify('filo_board',${id})`;
        return { ok: true };
      });
    });
  app.post(`${route}/agents`, async (req, res) => {
    const { id, user } = await access(req.params, req.cookies.sid, true);
    res.header("Cache-Control", "no-store");
    return agentCommand(db, id, user, req.body);
  });
  app.post(route, async (req) => {
    const { id, user } = await access(req.params, req.cookies.sid, true);
    const a = action.parse(req.body);
    return db.begin(async (tx) => {
      const [project] =
        await tx`select id,counter,settings,doing,review from projects where id=${id} for update`;
      if (!project) fail(404, "Project not found");
      const num = a.type === "create" ? project.counter + 1 : a.num;
      const [old] =
        await tx`select * from tasks where project=${id} and num=${num}`;
      if (a.type !== "create" && !old) fail(404, "Task not found");
      if ("version" in a && a.version !== old.version)
        fail(409, "Task changed. Reopen it to see the latest version.");
      if ("fields" in a && a.fields.assignee) {
        const [person] =
          await tx`select id from accounts where id=${a.fields.assignee} and (role in ('Owner','Admin') or id in(select account from memberships where project=${id} and role!='Viewer'))`;
        if (!person) fail(400, "Invalid assignee");
        if (
          old?.assignee !== a.fields.assignee &&
          (
            await tx`select 1 from agents where id=${a.fields.assignee} and (not enabled or mode='Planning')`
          ).length
        )
          fail(400, "Agent unavailable for task assignment.");
      }
      let body: string;
      if (a.type === "comment") body = a.text;
      else {
        const status =
          a.type === "move" ? a.status : (a.fields.status ?? old.status);
        const config = configOf(project);
        const column = config.columns.find((c) => c.id === status);
        if (!column) fail(400, "Unknown workflow status.");
        if (old && !allowed(config, old.status, status))
          fail(409, "This transition is disabled.");
        const extras = await validateValues(
          tx,
          id,
          config,
          a.type === "move" ? {} : (a.fields.extras ?? {}),
          old?.extras,
        );
        const limit = column.limit;
        const archived =
          a.type === "move"
            ? old.archived
            : (a.fields.archived ?? old.archived);
        if (limit && !archived && (old?.status !== status || old.archived)) {
          const [row] =
            await tx`select count(*)::int total from tasks where project=${id} and status=${status} and not archived`;
          if (row.total >= limit)
            fail(409, `${column.name} is at its WIP limit (${limit}).`);
        }
        if (
          old?.sprint &&
          !column.complete &&
          (
            await tx`select 1 from sprints where id=${old.sprint} and state='closed'`
          ).length
        ) {
          await tx`update tasks set sprint=null where project=${id} and num=${num}`;
        }
        if (a.type === "create") {
          await tx`update projects set counter=${num} where id=${id}`;
          await tx`insert into tasks ${tx({ ...a.fields, extras: JSON.stringify(extras), project: id, num, position: 0 })}`;
          body = "created this task";
        } else {
          const data =
            a.type === "move"
              ? { status }
              : { ...a.fields, extras: JSON.stringify(extras) };
          await tx`update tasks set ${tx(data)},version=version+1 where project=${id} and num=${num}`;
          body =
            status !== old.status
              ? "moved from " +
                config.columns.find((c) => c.id === old.status)?.name +
                " to " +
                column.name
              : a.type === "move"
                ? "reordered this task"
                : old.archived !== archived
                  ? a.fields.archived
                    ? "archived this task"
                    : "restored this task"
                  : "updated this task";
        }
        if (a.type !== "edit" || old.status !== status) {
          const rows =
            await tx`select num from tasks where project=${id} and status=${status} and num!=${num} order by position,num`;
          const order = rows.map((r) => r.num);
          const index =
            a.type === "move" && a.before !== null
              ? order.indexOf(a.before)
              : order.length;
          if (index < 0) fail(409, "Destination changed. Try again.");
          order.splice(index, 0, num);
          await tx`update tasks set position=x.pos from unnest(${order}::int[]) with ordinality as x(n,pos) where project=${id} and num=x.n and position!=x.pos`;
        }
      }
      await tx`insert into activity(project,num,actor,kind,body) values(${id},${num},${user.id},${a.type},${body})`;
      await tx`select pg_notify('filo_board',${id})`;
      await recordBurn(tx, id);
      if (a.type !== "move")
        await assigned(
          tx,
          project,
          num,
          user.id,
          old?.assignee,
          a.type === "comment" ? a.text : undefined,
        );
      return { num };
    });
  });
}
