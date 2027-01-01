import type postgres from "postgres";
import { planningCommand } from "../../packages/contracts/api.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
import type { ProjectRow } from "./projectQueries.ts";
import { appendRanks } from "./taskOrder.ts";
import { checkTransition } from "./workflow.ts";

type Tx = postgres.TransactionSql;
export async function recordBurn(tx: Tx, id: string) {
  await tx`insert into burn(sprint,remaining)
 select s.id,balance.remaining from sprints s cross join lateral
 (select coalesce(sum(points),0) remaining from tasks where sprint=s.id and not archived and not complete) balance
 where project=${id} and state='active' and balance.remaining is distinct from
 (select remaining from burn where sprint=s.id order by id desc limit 1)`;
}
export async function plan(
  tx: Tx,
  project: ProjectRow,
  actor: string,
  input: unknown,
) {
  const id = project.id;
  const a = planningCommand.parse(input);
  if (a.type === "limits") {
    if (a.revision !== project.revision) fail(409, "settingsChangedReload");
    await tx`update projects set revision=revision+1,doing=${a.doing},review=${a.review} where id=${id}`;
    return;
  }
  if (a.type === "plan") {
    if (a.ends < a.starts) fail(409, "endAfterStart");
    const { type, ...values } = a;
    await tx`insert into sprints ${tx({ ...values, project: id })}`;
    return;
  }
  const sprints =
    await tx`select * from sprints where project=${id} and state!='closed'`;
  const active = sprints.find((s) => s.state === "active");
  if (a.type === "start") {
    if (active || !sprints.some((s) => s.id === a.sprint))
      fail(409, "onePlannedSprint");
    await tx`update sprints set state='active', committed=(select coalesce(sum(points),0) from tasks where sprint=${a.sprint} and not archived) where id=${a.sprint}`;
    await recordBurn(tx, id);
  } else {
    const destination = sprints.find((s) => s.id === a.to);
    if (
      a.to !== null &&
      (!destination || (a.type === "close" && destination.state !== "planned"))
    )
      fail(409, "invalidSprintDestination");
    let moving: postgres.Row[];
    if (a.type === "close") {
      if (active?.id !== a.sprint) fail(409, "onlyActiveSprintComplete");
      await tx`update sprints set state='closed',finished=now(),delivered=(select coalesce(sum(points),0) from tasks where sprint=${a.sprint} and complete and not archived) where id=${a.sprint}`;
      moving =
        await tx`select num,status,extras from tasks where sprint=${a.sprint} and not complete and not archived order by position,num`;
    } else {
      const requested = a.items.map((i) => i.num);
      moving =
        await tx`select num,version,status,extras,archived,complete,sprint,points from unnest(${requested}::int[]) with ordinality as x(n,ord) join tasks on num=x.n and project=${id} order by x.ord`;
      if (
        new Set(requested).size !== requested.length ||
        moving.length !== requested.length ||
        moving.some(
          (task, i) =>
            task.archived ||
            task.complete ||
            task.version !== a.items[i].version,
        )
      )
        fail(409, "selectionChanged");
    }
    if (moving.length) {
      const nums = moving.map((task) => task.num);
      const config = configOf(project);
      const statuses: string[] = [];
      for (const task of moving) {
        const status = !destination
          ? "Backlog"
          : task.status === "Backlog" || a.type === "close"
            ? "Ready"
            : task.status;
        if (status !== task.status)
          await checkTransition(tx, id, config, task, status, false);
        statuses.push(status);
      }
      const append = moving.filter(
        (task) =>
          !destination || a.type === "close" || task.status === "Backlog",
      );
      const ranks = await appendRanks(
        tx,
        id,
        destination ? "Ready" : "Backlog",
        append.map((task) => task.num),
      );
      const positions = new Map(append.map((task, i) => [task.num, ranks[i]]));
      await tx`update tasks set sprint=${a.to},version=version+1,
 position=coalesce(items.rank,position),status=items.stage
 from unnest(${nums}::int[],${statuses}::text[],${nums.map((num) => positions.get(num) ?? null)}::int[]) as items(n,stage,rank)
 where project=${id} and num=items.n`;
      if (
        a.type === "assign" &&
        active &&
        moving.some(
          (t) => t.points && (t.sprint === active.id) !== (a.to === active.id),
        )
      )
        await recordBurn(tx, id);
      const body = destination
        ? `assigned to ${destination.name}`
        : "returned to backlog";
      await tx`insert into activity(project,num,actor,kind,body)
 select ${id},n,${actor},'sprint',${body} from unnest(${nums}::int[]) as moved(n)`;
    }
  }
}
