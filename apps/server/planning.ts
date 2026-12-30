import type postgres from "postgres";
import { z } from "zod";
import { configOf } from "./customize.ts";
import { checkTransition } from "./workflow.ts";

const sprint = z.int().positive();
const limit = z.int().min(0).max(999);
const commands = z.discriminatedUnion("type", [
  z.object({ type: z.literal("limits"), doing: limit, review: limit }),
  z.object({
    type: z.literal("plan"),
    name: z.string().trim().min(1).max(80),
    goal: z.string().trim().min(1).max(400),
    starts: z.iso.date(),
    ends: z.iso.date(),
    capacity: z.int().positive().max(99999),
  }),
  z.object({ type: z.literal("start"), sprint }),
  z.object({ type: z.literal("close"), sprint, to: sprint.nullable() }),
  z.object({
    type: z.literal("assign"),
    to: sprint.nullable(),
    items: z
      .array(z.object({ num: z.int().positive(), version: z.int().positive() }))
      .min(1)
      .max(500),
  }),
]);
function conflict(message: string): never {
  throw Object.assign(Error(message), { statusCode: 409 });
}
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
  project: postgres.Row,
  actor: string,
  input: unknown,
) {
  const id = project.id;
  const a = commands.parse(input);
  const sprints =
    await tx`select * from sprints where project=${id} and state!='closed'`;
  const active = sprints.find((s) => s.state === "active");
  if (a.type === "plan") {
    if (a.ends < a.starts) conflict("End date must be on or after start date.");
    const { type, ...values } = a;
    await tx`insert into sprints ${tx({ ...values, project: id })}`;
  } else if (a.type === "limits") {
    await tx`update projects set revision=revision+1,doing=${a.doing},review=${a.review} where id=${id}`;
  } else if (a.type === "start") {
    if (active || !sprints.some((s) => s.id === a.sprint))
      conflict("Only one planned sprint can start at a time.");
    await tx`update sprints set state='active', committed=(select coalesce(sum(points),0) from tasks where sprint=${a.sprint} and not archived) where id=${a.sprint}`;
  } else {
    const destination = sprints.find((s) => s.id === a.to);
    if (
      a.to !== null &&
      (!destination || (a.type === "close" && destination.state !== "planned"))
    )
      conflict("Invalid sprint destination.");
    let moving: postgres.Row[];
    if (a.type === "close") {
      if (active?.id !== a.sprint)
        conflict("Only the active sprint can be completed.");
      await tx`update sprints set state='closed',finished=now(),delivered=(select coalesce(sum(points),0) from tasks where sprint=${a.sprint} and complete and not archived) where id=${a.sprint}`;
      moving =
        await tx`select num,status,extras from tasks where sprint=${a.sprint} and not complete and not archived order by position,num`;
    } else {
      const requested = a.items.map((i) => i.num);
      moving =
        await tx`select num,version,status,extras,archived,complete from unnest(${requested}::int[]) with ordinality as x(n,ord) join tasks on num=x.n and project=${id} order by x.ord`;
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
        conflict("Selection changed. Reselect unfinished tasks.");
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
      await tx`with items as (select n,stage,ord from unnest(${nums}::int[],${statuses}::text[]) with ordinality as x(n,stage,ord)),
 offsets as (select coalesce(max(position),0) base from tasks where project=${id})
 update tasks set sprint=${a.to},version=version+1,
 position=case when ${!destination || a.type === "close"} or status='Backlog' then offsets.base+items.ord else position end,
 status=items.stage
 from items,offsets where project=${id} and num=items.n`;
      const body = destination
        ? `assigned to ${destination.name}`
        : "returned to backlog";
      await tx`insert into activity ${tx(nums.map((num) => ({ project: id, num, actor, kind: "sprint", body })))}`;
    }
  }
}
