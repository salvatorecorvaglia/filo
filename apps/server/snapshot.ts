import type postgres from "postgres";
import {
  activityPageSize,
  runPageSize,
  snapshotQuery,
} from "../../packages/contracts/api.ts";
import type { ProjectAccess } from "./access.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
import { type ProjectSettings, projectPeople } from "./projectQueries.ts";
export function snapshot(
  db: postgres.Sql,
  { id, admin, lead }: ProjectAccess,
  query: unknown,
) {
  const {
    view,
    task,
    beforeRun,
    runAgent,
    compact,
    archives,
    descriptions,
    detail,
    beforeActivity,
  } = snapshotQuery.parse(query);
  const lean = !!compact && !!view;
  const single = lean && !!detail && !!task && view !== "agents";
  const agents = view === "agents";
  const interactive = view === "board" || view === "planning";
  const metrics = !view || view === "planning";
  return db.begin("isolation level repeatable read", async (tx) => {
    const [project] = await tx<
      (ProjectSettings & { revision: number; code: string })[]
    >`select settings,revision,doing,review,coalesce(code,'FIL') code from projects where id=${id}`;
    if (!project) fail(404, "projectNotFound");
    const settings = configOf(project);
    const people =
      agents || single ? [] : await projectPeople(tx, id, "assignment");
    const activity =
      agents || (view && !task)
        ? []
        : await tx`select a.id,num,name,created::text,kind,body from activity a join accounts u on actor=u.id where project=${id} ${task ? tx`and num=${task}` : tx``} ${lean && beforeActivity ? tx`and a.id<${beforeActivity}` : tx``} order by a.id desc ${lean ? tx`limit ${activityPageSize + 1}` : tx``}`;
    const comments =
      interactive && !single
        ? await tx`select num,count(*)::int total from activity where project=${id} and kind='comment' group by num`
        : [];
    const counts = new Map(comments.map((c) => [c.num, c.total]));
    const paged = agents || (lean && (!!task || view === "planning"));
    const history =
      lean && interactive
        ? task
          ? tx`and r.num=${task}`
          : view === "planning"
            ? tx`and r.sprint is not null`
            : tx`and r.num is not null and r.state in ('queued','working','review')`
        : interactive
          ? tx`and (r.num=${task ?? null} or (r.sprint is not null and ${view === "planning"}) or (r.num is not null and r.state in ('queued','working','review')))`
          : tx``;
    const output = interactive
      ? tx`case when r.num=${task ?? null} or r.sprint is not null then r.output end as output`
      : tx`r.output`;
    const filter = agents && runAgent ? tx`and r.agent=${runAgent}` : tx``;
    const cursor =
      paged && beforeRun
        ? tx`and (r.created,r.id)<(select created,id from runs where project=${id} and id=${beforeRun})`
        : tx``;
    const limit = paged ? tx`limit ${runPageSize + 1}` : tx``;
    const rows =
      await tx`select r.id,agent,sprint,num,state,version,${output},error,attempts,tokens,r.created::text,request.name as requested_by,decision.name as reviewed_by from runs r join accounts request on request.id=r.requester left join accounts decision on decision.id=r.reviewer where project=${id} ${history} ${filter} ${cursor} order by r.created desc,r.id desc ${limit}`;
    const runs = paged ? rows.slice(0, runPageSize) : rows;
    const refs =
      lean && agents
        ? [
            ...new Set(
              runs.flatMap((r) =>
                r.num
                  ? [r.num]
                  : (r.output?.items?.map(
                      (item: { num: number }) => item.num,
                    ) ?? []),
              ),
            ),
          ]
        : [];
    const scope = agents
      ? tx`and num=any(${refs}::int[])`
      : single
        ? tx`and (num=${task} or parent=${task})`
        : archives
          ? tx``
          : tx`and (not archived or num=${task ?? null} or parent=${task ?? null})`;
    const tasks = lean
      ? await tx`select num,title,status,priority,assignee,labels,version,archived,sprint,points,extras,complete,parent,to_char(due,'YYYY-MM-DD') as due_text
 ${descriptions || single ? tx`,description` : task ? tx`,case when num=${task} then description end as description` : tx``}
 from tasks where project=${id} ${scope} order by position,num`
      : await tx`select project,num,title,description,status,priority,assignee,labels,version,position,archived,sprint,points,started_at::text,done_at::text,extras,complete,parent,to_char(due,'YYYY-MM-DD') as due_text from tasks t where project=${id} order by position,num`;

    const page = {
      runs,
      nextRun:
        paged && rows.length > runPageSize
          ? runs[runPageSize - 1].id
          : undefined,
      tasks: tasks.map((t) => ({
        ...t,
        ...(lean
          ? { due_text: undefined, description: t.description ?? undefined }
          : {}),
        due: t.due_text,
        comments: agents || single ? undefined : (counts.get(t.num) ?? 0),
      })),
      activity: lean ? activity.slice(0, activityPageSize) : activity,
      nextActivity:
        lean && activity.length > activityPageSize
          ? activity[activityPageSize - 1].id
          : undefined,
    };
    if (single) return page;
    return {
      ...project,
      admin,
      paused: (await tx`select paused from organization`)[0].paused,
      provider: (
        await tx`select model ${admin ? tx`,revision,endpoint,retries,timeout,workers,secret is not null as has_key` : tx``} from providers where project=${id}`
      )[0],
      agents:
        await tx`select id,revision,name,specialty,mode,enabled,trigger_mode ${lead ? tx`,instructions` : tx``} from agents where project=${id} order by name`,
      tokenUsage:
        lead && agents
          ? await tx`select id,token_last_used::text,token_expires::text from agents where project=${id} and token_hash is not null`
          : undefined,
      ...page,
      activeAgents: agents
        ? (
            await tx`select distinct agent from runs where project=${id} and state in ('queued','working')`
          ).map((r) => r.agent)
        : undefined,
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
      fieldPeople:
        !agents &&
        settings.fields.some((f) => !f.archived && f.kind === "Member")
          ? await projectPeople(tx, id, "field")
          : undefined,
    };
  });
}
