import type postgres from "postgres";
import {
  activityPageSize,
  activityQuery,
  snapshotQuery,
} from "../../packages/contracts/api.ts";
import { checkSession, type ProjectAccess } from "./access.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
import { type ProjectSettings, projectPeople } from "./projectQueries.ts";
export function snapshot(
  db: postgres.Sql,
  context: ProjectAccess,
  query: unknown,
) {
  const {
    view,
    task,
    compact,
    archives,
    descriptions,
    detail,
    history,
    beforeActivity,
  } = snapshotQuery.parse(query);
  const { id, admin } = context;
  const lean = !!compact && !!view;
  const single = lean && !!detail && !!task;
  const interactive = view === "board" || view === "planning";
  const lazy =
    history === "paged" || (view === "planning" && history === "lazy");
  const metrics = !view || view === "planning";
  return db.begin("isolation level repeatable read", async (tx) => {
    await checkReader(tx, context);
    const [project] = await tx<
      (ProjectSettings & { revision: number; code: string })[]
    >`select settings,revision,doing,review,coalesce(code,'FIL') code from projects where id=${id}`;
    if (!project) fail(404, "projectNotFound");
    const settings = configOf(project);
    const people = single ? [] : await projectPeople(tx, id, "assignment");
    const events =
      view && !task
        ? { activity: [] }
        : await readActivity(
            tx,
            id,
            task,
            beforeActivity,
            lean || history === "paged",
          );
    const scope = single
      ? tx`and num=${task}`
      : archives
        ? tx``
        : task
          ? tx`and (not archived or num=${task})`
          : tx`and not archived`;
    const tasks = lean
      ? await tx`select comment_count as comments,num,title,status,priority,assignee,labels,version,archived,sprint,points,extras,complete,to_char(due,'YYYY-MM-DD') as due
 ${descriptions || single ? tx`,description` : task ? tx`,case when num=${task} then description end as description` : tx``}
 from tasks where project=${id} ${scope} order by position,num`
      : await tx`select comment_count as comments,project,num,title,description,status,priority,assignee,labels,version,position,archived,sprint,points,started_at::text,done_at::text,extras,complete,to_char(due,'YYYY-MM-DD') as due_text from tasks t where project=${id} order by position,num`;

    // Compact rows already match the wire format. Avoid a second object per card.
    if (single && tasks[0]) delete tasks[0].comments;
    if (lean && task && !single && !descriptions) {
      for (const row of tasks)
        if (row.description === null) delete row.description;
    }
    const page = {
      ...events,
      tasks: lean
        ? tasks
        : tasks.map((t) => ({
            ...t,
            due: t.due_text,
            comments: interactive ? t.comments : 0,
          })),
    };
    if (single) return { ...page, revision: project.revision };
    return {
      ...project,
      admin,
      ...page,
      settings,
      sprints:
        await tx`select id,name,goal,starts::text,ends::text,capacity,state,committed,delivered ${lazy ? tx`,(select b.id from burn b where b.sprint=s.id order by b.id desc limit 1) as "latestBurn"` : tx``} from sprints s where project=${id} order by starts,id`,
      burn:
        lazy || !metrics
          ? []
          : await tx`select sprint,recorded::text,remaining from burn join sprints s on s.id=sprint where s.project=${id} order by burn.id`,
      flow: !metrics
        ? { throughput: 0, hours: null }
        : (
            await tx`select count(*)::int throughput,avg(extract(epoch from done_at-started_at)/3600)::float8 hours from tasks where project=${id} and done_at>=now()-interval '30 days'`
          )[0],
      people,
      fieldPeople: settings.fields.some(
        (f) => !f.archived && f.kind === "Member",
      )
        ? await projectPeople(tx, id, "field")
        : undefined,
    };
  });
}

async function checkReader(
  tx: postgres.TransactionSql,
  { id, user, sessionHash, role, admin }: ProjectAccess,
) {
  await checkSession(tx, user, sessionHash);
  if (!admin) {
    const [membership] =
      await tx`select role from memberships where project=${id} and account=${user.id}`;
    if (!membership || membership.role !== role) fail(403, "accessDenied");
  }
}

async function readActivity(
  tx: postgres.TransactionSql,
  id: string,
  task: number | undefined,
  before: number | undefined,
  paged: boolean,
) {
  const rows =
    await tx`select a.id,num,name,created::text,kind,body from activity a join accounts u on actor=u.id where project=${id} ${task ? tx`and num=${task}` : tx``} ${paged && before ? tx`and a.id<${before}` : tx``} order by a.id desc ${paged ? tx`limit ${activityPageSize + 1}` : tx``}`;
  if (!paged || rows.length <= activityPageSize) return { activity: rows };
  return {
    activity: rows.slice(0, activityPageSize),
    nextActivity: rows[activityPageSize - 1].id,
  };
}

export function projectActivity(
  db: postgres.Sql,
  context: ProjectAccess,
  query: unknown,
) {
  const { task, beforeActivity } = activityQuery.parse(query);
  return db.begin("isolation level repeatable read", async (tx) => {
    await checkReader(tx, context);
    if (!(await tx`select id from projects where id=${context.id}`).length)
      fail(404, "projectNotFound");
    return readActivity(tx, context.id, task, beforeActivity, true);
  });
}
