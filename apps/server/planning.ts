import type postgres from "postgres";
import { z } from "zod";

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
export async function plan(tx: Tx, id: string, actor: string, input: unknown) {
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
    let nums: number[];
    if (a.type === "close") {
      if (active?.id !== a.sprint)
        conflict("Only the active sprint can be completed.");
      await tx`update sprints set state='closed',finished=now(),delivered=(select coalesce(sum(points),0) from tasks where sprint=${a.sprint} and complete and not archived) where id=${a.sprint}`;
      nums = (
        await tx`select num from tasks where sprint=${a.sprint} and not complete order by position,num`
      ).map((r) => r.num);
    } else {
      const rows =
        await tx`select num,version,status,archived,complete from tasks where project=${id} and num in ${tx(a.items.map((i) => i.num))}`;
      if (
        rows.length !== a.items.length ||
        rows.some(
          (r) =>
            r.archived ||
            r.complete ||
            !a.items.some((i) => i.num === r.num && i.version === r.version),
        )
      )
        conflict("Selection changed. Reselect unfinished tasks.");
      nums = a.items.map((i) => i.num);
    }
    if (nums.length) {
      await tx`with items as (select n,ord from unnest(${nums}::int[]) with ordinality as x(n,ord)),
 offsets as (select coalesce(max(position),0) base from tasks where project=${id})
 update tasks set sprint=${a.to},version=version+1,
 position=case when ${!destination || a.type === "close"} or status='Backlog' then offsets.base+items.ord else position end,
 status=case when ${!destination} then 'Backlog' when status='Backlog' or ${a.type === "close"} then 'Ready' else status end
 from items,offsets where project=${id} and num=items.n`;
      const body = destination
        ? `assigned to ${destination.name}`
        : "returned to backlog";
      await tx`insert into activity ${tx(nums.map((num) => ({ project: id, num, actor, kind: "sprint", body })))}`;
    }
  }
}
