import type postgres from "postgres";
import type { z } from "zod";
import { result, suggestion } from "../../packages/contracts/agents.ts";
import { agentReady } from "../../packages/contracts/tasks.ts";
import { configOf, validateValues } from "./customize.ts";
import { fail } from "./errors.ts";
import { plan, recordBurn } from "./planning.ts";
import {
  type ProjectRow,
  type WorkflowTask,
  workflowTask,
} from "./projectQueries.ts";
import { checkTransition } from "./workflow.ts";

type Tx = postgres.TransactionSql;
type Row = postgres.Row;

export async function notify(tx: Tx, id: string) {
  await tx`select pg_notify('filo_board',${id})`;
}
export async function lock(tx: Tx, id: string) {
  const [p] = await tx<
    ProjectRow[]
  >`select * from projects where id=${id} for update`;
  if (!p) fail(404, "projectUnavailable");
  return p;
}
export async function available(tx: Tx) {
  if ((await tx`select paused from organization for share`)[0].paused)
    fail(409, "allAgentsPaused");
}
export async function activity(
  tx: Tx,
  id: string,
  num: number,
  actor: string,
  body: string,
) {
  await tx`insert into activity(project,num,actor,kind,body) values(${id},${num},${actor},'agent',${body})`;
}
export async function taskAt(
  tx: Tx,
  p: ProjectRow,
  num: number,
  version: number,
) {
  const t = await workflowTask(tx, p.id, num);
  if (!t || t.archived || t.complete || t.version !== version)
    fail(409, "taskChangedUnavailable");
  return t;
}
async function transition(
  tx: Tx,
  p: ProjectRow,
  t: WorkflowTask,
  status: string,
  actor: string,
  claim = false,
) {
  const config = configOf(p);
  const { column } = await checkTransition(tx, p.id, config, t, status, false);
  const [lane] =
    await tx`select coalesce(max(position),0)+1 pos from tasks where project=${p.id} and status=${status} and not archived`;
  const [next] = await tx<
    WorkflowTask[]
  >`update tasks set status=${status},assignee=${claim ? actor : t.assignee},position=${t.status === status ? t.position : lane.pos},version=version+1 where project=${p.id} and num=${t.num} returning *`;
  await activity(
    tx,
    p.id,
    t.num,
    actor,
    (claim ? "picked up work · " : "moved to ") + column.name,
  );
  await recordBurn(tx, p.id);
  return next;
}
export async function queue(
  tx: Tx,
  p: ProjectRow,
  agent: Row,
  user: string,
  task?: WorkflowTask,
  sprint?: number,
  claim = false,
) {
  await available(tx);
  if (!agent?.enabled) fail(409, "agentDisabled");
  if ((agent.mode === "Planning") !== !!sprint)
    fail(409, "selectCompatibleAgent");
  if (
    agent.mode !== "External" &&
    !(await tx`select 1 from providers where project=${p.id}`).length
  )
    fail(409, "configureProviderFirst");
  if (
    sprint &&
    !(
      await tx`select 1 from sprints where project=${p.id} and id=${sprint} and state!='closed'`
    ).length
  )
    fail(409, "sprintUnavailable");
  if (task) {
    if (
      (
        await tx`select 1 from runs where project=${p.id} and num=${task.num} and state in ('queued','working')`
      ).length
    )
      fail(409, "runActive");
    if (task.complete || task.archived) fail(409, "taskUnavailable");
    if (
      agent.mode === "External" &&
      (
        await tx`select 1 from runs where project=${p.id} and num=${task.num} and version=${task.version} and state='review'`
      ).length
    )
      fail(409, "awaitingHumanReview");

    if (claim && task.assignee !== agent.id && !agentReady(task))
      fail(403, "onlyAssignedAgentReady");
    if (claim || task.assignee === agent.id)
      task = await transition(tx, p, task, "In progress", agent.id, true);
  }
  const [run] =
    await tx`insert into runs(project,agent,num,version,sprint,requester,state) values(${p.id},${agent.id},${task?.num ?? null},${task?.version ?? null},${sprint ?? null},${user},${agent.mode === "External" ? "working" : "queued"}) returning id,version`;
  // PostgreSQL delivers the signal only after the queued row commits.
  if (agent.mode !== "External") await tx`select pg_notify('filo_queue','')`;
  await notify(tx, p.id);
  return run;
}
export async function assigned(
  tx: Tx,
  p: ProjectRow,
  num: number,
  actor: string,
  previous?: string,
  comment?: string,
) {
  const t = await workflowTask(tx, p.id, num);
  if (!t || t.archived || t.complete) return;
  if (!comment && (!t.assignee || t.assignee === previous)) return;
  const agents =
    await tx`select * from agents where project=${p.id} and enabled and mode in ('BDD','Refinement') order by length(name) desc`;
  const agent = agents.find((a) =>
    comment
      ? comment.toLowerCase().startsWith(`@${a.name.toLowerCase()} `)
      : t.assignee === a.id,
  );
  if (
    !agent ||
    (!comment &&
      (t.assignee === previous || agent.trigger_mode !== "Assignment"))
  )
    return;
  if (
    (await tx`select paused from organization`)[0].paused ||
    !(await tx`select 1 from providers where project=${p.id}`).length
  )
    return;
  if (
    (
      await tx`select 1 from runs where project=${p.id} and num=${num} and state in ('queued','working')`
    ).length
  )
    return;
  await queue(tx, p, agent, actor, t);
}
export async function submit(
  tx: Tx,
  p: ProjectRow,
  r: Row,
  raw: unknown,
  tokens: number | null = null,
  candidates: Row[] = [],
) {
  await available(tx);
  let version = r.version,
    output:
      | z.infer<typeof result>
      | { summary: string; items: { num: number; version: number }[] };
  if (r.num) {
    const task = await taskAt(tx, p, r.num, r.version);
    output = result.parse(raw);
    if (r.mode === "BDD" && !output.scenarios.length)
      fail(409, "missingBddScenarios");
    if (task.assignee === r.agent) {
      // Resolve this run before its own transition invalidates the old task version.
      await tx`update runs set state='review' where id=${r.id}`;
      version = (await transition(tx, p, task, "Review", r.agent)).version;
    }
    await activity(tx, p.id, r.num, r.agent, output.summary);
  } else {
    const s = suggestion.parse(raw);
    const items = [...new Set(s.items)].map((num) => {
      const candidate = candidates.find((t) => t.num === num);
      if (!candidate) fail(409, "unknownSprintCandidate");
      return { num, version: candidate.version };
    });
    output = { summary: s.summary, items };
  }
  await tx`update runs set state='review',output=${tx.json(output)},version=${version},tokens=${tokens},updated=now(),lease=null where id=${r.id}`;
  await notify(tx, p.id);
}
export async function decide(
  tx: Tx,
  p: ProjectRow,
  r: Row,
  actor: string,
  action: string,
  selection?: number[],
  createChildren = true,
) {
  if (action === "cancel") {
    if (!["working", "queued"].includes(r.state))
      fail(409, "runAlreadyFinished");
    await tx`select pg_notify('filo_abort',${r.id}::text)`;
  } else if (r.state !== "review") fail(409, "proposalAlreadyResolved");
  if (action === "approve" || action === "complete") {
    if (r.sprint) {
      if (action === "complete") fail(409, "invalidPlanningAction");
      const items = r.output.items.filter(
        (item: Row) => !selection || selection.includes(item.num),
      );
      if (selection && selection.length !== items.length)
        fail(409, "onlyProposedTasksApproved");
      await tx`update runs set output=${tx.json({ ...r.output, accepted: items.map((t: Row) => t.num) })} where id=${r.id}`;
      await plan(tx, p, actor, {
        type: "assign",
        to: r.sprint,
        items,
      });
      await recordBurn(tx, p.id);
    } else {
      const t = await taskAt(tx, p, r.num, r.version);
      if (
        action === "complete" &&
        (t.assignee !== r.agent || t.status !== "Review")
      )
        fail(409, "onlyAssignedReviewComplete");
      if (r.output.description)
        await tx`update tasks set description=${r.output.description},version=version+1 where project=${p.id} and num=${r.num}`;
      if (r.output.subtasks?.length && !createChildren)
        await tx`update runs set output=${tx.json({ ...r.output, skippedChildren: true })} where id=${r.id}`;
      if (r.output.subtasks?.length && createChildren) {
        const conf = configOf(p);
        await validateValues(tx, p.id, conf, {});
        const [backlog] =
          await tx`select coalesce(max(position),0) as last from tasks where project=${p.id} and status='Backlog'`;
        let position = backlog.last;
        for (const title of r.output.subtasks) {
          const [row] =
            await tx`update projects set counter=counter+1 where id=${p.id} returning counter`;
          await tx`insert into tasks(project,num,title,description,status,priority,labels,position,parent) values(${p.id},${row.counter},${title},'','Backlog','Medium','',${++position},${r.num})`;
          await activity(
            tx,
            p.id,
            row.counter,
            actor,
            `approved subtask of #${r.num}`,
          );
        }
      }
      if (action === "complete") await transition(tx, p, t, "Done", actor);
    }
  }
  const state =
    action === "cancel"
      ? "cancelled"
      : action === "reject"
        ? "rejected"
        : "approved";
  await tx`update runs set state=${state},reviewer=${actor},updated=now(),lease=null where id=${r.id}`;
  if (r.num) await activity(tx, p.id, r.num, actor, `${state} agent work`);
  await notify(tx, p.id);
}
