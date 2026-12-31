import type postgres from "postgres";
import type { z } from "zod";
import { result, suggestion } from "../../packages/contracts/agents.ts";
import { configOf, validateValues } from "./customize.ts";
import { conflict as fail } from "./errors.ts";
import { plan, recordBurn } from "./planning.ts";
import { checkTransition } from "./workflow.ts";

type Tx = postgres.TransactionSql;
type Row = postgres.Row;

export async function notify(tx: Tx, id: string) {
  await tx`select pg_notify('filo_board',${id})`;
}
export async function lock(tx: Tx, id: string) {
  const [p] = await tx`select * from projects where id=${id} for update`;
  if (!p) fail("Project unavailable", 404);
  return p;
}
export async function available(tx: Tx) {
  if ((await tx`select paused from organization for share`)[0].paused)
    fail("All agents are paused.");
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
function eligible(task: Row) {
  return (
    task.status === "Ready" &&
    !task.assignee &&
    task.labels
      .split(",")
      .some((s: string) => s.trim().toLowerCase() === "agent-ready")
  );
}
export async function taskAt(tx: Tx, p: Row, num: number, version: number) {
  const [t] =
    await tx`select * from tasks where project=${p.id} and num=${num}`;
  if (!t || t.archived || t.complete || t.version !== version)
    fail("Task changed or unavailable. Refresh before retrying.");
  return t;
}
async function transition(
  tx: Tx,
  p: Row,
  t: Row,
  status: string,
  actor: string,
  claim = false,
) {
  const config = configOf(p);
  const { column } = await checkTransition(tx, p.id, config, t, status, false);
  const [lane] =
    await tx`select coalesce(max(position),0)+1 pos from tasks where project=${p.id} and status=${status} and not archived`;
  const [next] =
    await tx`update tasks set status=${status},assignee=${claim ? actor : t.assignee},position=${t.status === status ? t.position : lane.pos},version=version+1 where project=${p.id} and num=${t.num} returning *`;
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
  p: Row,
  agent: Row,
  user: string,
  task?: Row,
  sprint?: number,
  claim = false,
) {
  await available(tx);
  if (!agent?.enabled) fail("Agent disabled.");
  if ((agent.mode === "Planning") !== !!sprint)
    fail("Select a compatible agent.");
  if (
    agent.mode !== "External" &&
    !(await tx`select 1 from providers where project=${p.id}`).length
  )
    fail("Configure a model provider first.");
  if (
    sprint &&
    !(
      await tx`select 1 from sprints where project=${p.id} and id=${sprint} and state!='closed'`
    ).length
  )
    fail("Sprint unavailable.");
  if (task) {
    if (
      (
        await tx`select 1 from runs where project=${p.id} and num=${task.num} and state in ('queued','working')`
      ).length
    )
      fail("Task already has an active run.");
    if (task.complete || task.archived) fail("Task unavailable.");
    if (
      agent.mode === "External" &&
      (
        await tx`select 1 from runs where project=${p.id} and num=${task.num} and version=${task.version} and state='review'`
      ).length
    )
      fail("Awaiting human review.");

    if (claim && task.assignee !== agent.id && !eligible(task))
      fail("Only assigned or agent-ready work can be claimed.", 403);
    if (claim || task.assignee === agent.id)
      task = await transition(tx, p, task, "In progress", agent.id, true);
  }
  const [run] =
    await tx`insert into runs(project,agent,num,version,sprint,requester,state) values(${p.id},${agent.id},${task?.num ?? null},${task?.version ?? null},${sprint ?? null},${user},${agent.mode === "External" ? "working" : "queued"}) returning id,version`;
  await notify(tx, p.id);
  return run;
}
export async function assigned(
  tx: Tx,
  p: Row,
  num: number,
  actor: string,
  previous?: string,
  comment?: string,
) {
  const [t] =
    await tx`select * from tasks where project=${p.id} and num=${num}`;
  if (t.archived || t.complete) return;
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
  p: Row,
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
      fail("Missing BDD scenarios.");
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
      if (!candidate) fail("Unknown sprint candidate.");
      return { num, version: candidate.version };
    });
    output = { summary: s.summary, items };
  }
  await tx`update runs set state='review',output=${tx.json(output)},version=${version},tokens=${tokens},updated=now(),lease=null where id=${r.id}`;
  await notify(tx, p.id);
}
export async function decide(
  tx: Tx,
  p: Row,
  r: Row,
  actor: string,
  action: string,
  selection?: number[],
  createChildren = true,
) {
  if (action === "cancel") {
    if (!["working", "queued"].includes(r.state)) fail("Run already finished.");
    await tx`select pg_notify('filo_abort',${r.id}::text)`;
  } else if (r.state !== "review") fail("Proposal already resolved.");
  if (action === "approve" || action === "complete") {
    if (r.sprint) {
      if (action === "complete") fail("Invalid planning action.");
      const items = r.output.items.filter(
        (item: Row) => !selection || selection.includes(item.num),
      );
      if (selection && selection.length !== items.length)
        fail("Only proposed tasks can be approved.");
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
        fail("Only assigned work in Review can be completed.");
      if (r.output.description)
        await tx`update tasks set description=${r.output.description},version=version+1 where project=${p.id} and num=${r.num}`;
      if (r.output.subtasks?.length && !createChildren)
        await tx`update runs set output=${tx.json({ ...r.output, skippedChildren: true })} where id=${r.id}`;
      if (r.output.subtasks?.length && createChildren) {
        const conf = configOf(p);
        await validateValues(tx, p.id, conf, {});
        for (const title of r.output.subtasks) {
          const [row] =
            await tx`update projects set counter=counter+1 where id=${p.id} returning counter`;
          await tx`insert into tasks(project,num,title,description,status,priority,labels,position,parent) values(${p.id},${row.counter},${title},'','Backlog','Medium','',${row.counter},${r.num})`;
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
