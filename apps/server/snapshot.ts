import type postgres from "postgres";
import {
  activityPageSize,
  snapshotQuery,
} from "../../packages/contracts/api.ts";
import type { ProjectAccess } from "./access.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
import { type ProjectSettings, projectPeople } from "./projectQueries.ts";
export function snapshot(
  db: postgres.Sql,
  { id, admin }: ProjectAccess,
  query: unknown,
) {
  const {
    view,
    task,
    compact,
    archives,
    descriptions,
    detail,
    beforeActivity,
  } = snapshotQuery.parse(query);
  const lean = !!compact && !!view;
  const single = lean && !!detail && !!task;
  const interactive = view === "board" || view === "planning";
  const metrics = !view || view === "planning";
  return db.begin("isolation level repeatable read", async (tx) => {
    const [project] = await tx<
      (ProjectSettings & { revision: number; code: string })[]
    >`select settings,revision,doing,review,coalesce(code,'FIL') code from projects where id=${id}`;
    if (!project) fail(404, "projectNotFound");
    const settings = configOf(project);
    const people = single ? [] : await projectPeople(tx, id, "assignment");
    const activity =
      view && !task
        ? []
        : await tx`select a.id,num,name,created::text,kind,body from activity a join accounts u on actor=u.id where project=${id} ${task ? tx`and num=${task}` : tx``} ${lean && beforeActivity ? tx`and a.id<${beforeActivity}` : tx``} order by a.id desc ${lean ? tx`limit ${activityPageSize + 1}` : tx``}`;
    const comments =
      interactive && !single
        ? await tx`select num,count(*)::int total from activity where project=${id} and kind='comment' group by num`
        : [];
    const counts = new Map(comments.map((c) => [c.num, c.total]));
    const scope = single
      ? tx`and num=${task}`
      : archives
        ? tx``
        : tx`and (not archived or num=${task ?? null})`;
    const tasks = lean
      ? await tx`select num,title,status,priority,assignee,labels,version,archived,sprint,points,extras,complete,to_char(due,'YYYY-MM-DD') as due_text
 ${descriptions || single ? tx`,description` : task ? tx`,case when num=${task} then description end as description` : tx``}
 from tasks where project=${id} ${scope} order by position,num`
      : await tx`select project,num,title,description,status,priority,assignee,labels,version,position,archived,sprint,points,started_at::text,done_at::text,extras,complete,to_char(due,'YYYY-MM-DD') as due_text from tasks t where project=${id} order by position,num`;

    const page = {
      tasks: tasks.map((t) => ({
        ...t,
        ...(lean
          ? { due_text: undefined, description: t.description ?? undefined }
          : {}),
        due: t.due_text,
        comments: single ? undefined : (counts.get(t.num) ?? 0),
      })),
      activity: lean ? activity.slice(0, activityPageSize) : activity,
      nextActivity:
        lean && activity.length > activityPageSize
          ? activity[activityPageSize - 1].id
          : undefined,
    };
    if (single) return { ...page, revision: project.revision };
    return {
      ...project,
      admin,
      ...page,
      settings,
      sprints:
        await tx`select id,name,goal,starts::text,ends::text,capacity,state,committed,delivered from sprints where project=${id} order by starts,id`,
      burn: !metrics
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
