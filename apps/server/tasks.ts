import type postgres from "postgres";
import { taskCommand } from "../../packages/contracts/tasks.ts";
import type { ProjectAccess } from "./access.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
import { recordBurn } from "./planning.ts";
import { assigned } from "./runs.ts";
import { checkTransition } from "./workflow.ts";
export function mutateTask(
  db: postgres.Sql,
  { id, user }: ProjectAccess,
  body: unknown,
) {
  const a = taskCommand.parse(body);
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
      const archived =
        a.type === "move" ? old.archived : (a.fields.archived ?? old.archived);
      const { column, extras } = await checkTransition(
        tx,
        id,
        config,
        old,
        status,
        archived,
        a.type === "move" ? {} : a.fields.extras,
      );
      if (
        old?.sprint &&
        !archived &&
        !column.complete &&
        (
          await tx`select 1 from sprints where id=${old.sprint} and state='closed'`
        ).length
      ) {
        await tx`update tasks set sprint=null where project=${id} and num=${num}`;
      }
      if (a.type === "create") {
        await tx`update projects set counter=${num} where id=${id}`;
        await tx`insert into tasks ${tx({ ...a.fields, extras: tx.json(extras), project: id, num, position: 0 })}`;
        body = "created this task";
      } else {
        const data =
          a.type === "move"
            ? { status }
            : { ...a.fields, extras: tx.json(extras) };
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
}
