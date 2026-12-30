import type postgres from "postgres";
import { runPageSize, snapshotQuery } from "../../packages/contracts/api.ts";
import type { ProjectAccess } from "./access.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
export function snapshot(
  db: postgres.Sql,
  { id, admin, lead }: ProjectAccess,
  query: unknown,
) {
  const { view, task, library, beforeRun, runAgent } =
    snapshotQuery.parse(query);
  const extensions = view === "extensions";
  const agents = view === "agents";
  const interactive = view === "board" || view === "planning";
  const metrics = !view || view === "planning";
  return db.begin("isolation level repeatable read", async (tx) => {
    const [project] =
      await tx`select settings,revision,doing,review,coalesce(code,'FIL') code from projects where id=${id}`;
    if (!project) fail(404, "Project not found");
    if (extensions) {
      const installed =
        await tx`select manifest from extensions where project=${id} order by installed_at desc`;
      return {
        ...project,
        settings: configOf(project),
        admin,
        paused: (await tx`select paused from organization`)[0].paused,
        installed: installed.map((r) => r.manifest),
        people: [],
        tasks: [],
        runs: [],
        agents: [],
        activity: [],
        sprints: [],
        burn: [],
        flow: { throughput: 0, hours: null },
      };
    }
    const people = agents
      ? []
      : await tx`select id,name from accounts where role in ('Owner','Admin') or id in(select account from memberships where project=${id} and role!='Viewer') order by name`;
    const tasks =
      await tx`select project,num,title,description,status,priority,assignee,labels,version,position,archived,sprint,points,started_at::text,done_at::text,extras,complete,parent,to_char(due,'YYYY-MM-DD') as due_text from tasks t where project=${id} order by position,num`;
    const activity =
      agents || (view && !task)
        ? []
        : await tx`select a.id,num,name,created::text,kind,body from activity a join accounts u on actor=u.id where project=${id} ${task ? tx`and num=${task}` : tx``} order by a.id desc`;
    const comments = interactive
      ? await tx`select num,count(*)::int total from activity where project=${id} and kind='comment' group by num`
      : [];
    const counts = new Map(comments.map((c) => [c.num, c.total]));
    const history = interactive
      ? tx`and (r.num=${task ?? null} or (r.sprint is not null and ${view === "planning"}) or (r.num is not null and r.state in ('queued','working','review')))`
      : tx``;
    const output = interactive
      ? tx`case when r.num=${task ?? null} or r.sprint is not null then r.output end as output`
      : tx`r.output`;
    const filter = agents && runAgent ? tx`and r.agent=${runAgent}` : tx``;
    const cursor =
      agents && beforeRun
        ? tx`and (r.created,r.id)<(select created,id from runs where project=${id} and id=${beforeRun})`
        : tx``;
    const limit = agents ? tx`limit ${runPageSize + 1}` : tx``;
    const runs =
      await tx`select r.id,agent,sprint,num,state,version,${output},error,attempts,tokens,r.created::text,request.name as requested_by,decision.name as reviewed_by from runs r join accounts request on request.id=r.requester left join accounts decision on decision.id=r.reviewer where project=${id} ${history} ${filter} ${cursor} order by r.created desc,r.id desc ${limit}`;
    return {
      ...project,
      admin,
      paused: (await tx`select paused from organization`)[0].paused,
      provider: (
        await tx`select model ${admin ? tx`,endpoint,retries,timeout,workers,secret is not null as has_key` : tx``} from providers where project=${id}`
      )[0],
      agents:
        await tx`select id,name,specialty,mode,enabled,trigger_mode ${lead ? tx`,instructions` : tx``} from agents where project=${id} order by name`,
      tokenUsage:
        lead && (agents || library === "1")
          ? await tx`select id,token_last_used::text,token_expires::text from agents where project=${id} and token_hash is not null`
          : undefined,
      runs: agents ? runs.slice(0, runPageSize) : runs,
      nextRun:
        agents && runs.length > runPageSize
          ? runs[runPageSize - 1].id
          : undefined,
      activeAgents: agents
        ? (
            await tx`select distinct agent from runs where project=${id} and state in ('queued','working')`
          ).map((r) => r.agent)
        : undefined,
      installed:
        agents || library === "1"
          ? (
              await tx`select manifest from extensions where project=${id} order by installed_at desc`
            ).map((r) => r.manifest)
          : [],
      settings: configOf(project),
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
      tasks: tasks.map((t) => ({
        ...t,
        due: t.due_text,
        comments: agents ? undefined : (counts.get(t.num) ?? 0),
      })),
      activity,
    };
  });
}
