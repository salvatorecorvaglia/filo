import type postgres from "postgres";
import { taskCommand } from "../../packages/contracts/tasks.ts";
import { checkWriter, type ProjectAccess } from "./access.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
import { recordBurn } from "./planning.ts";
import {
  type ProjectRow,
  projectPeople,
  workflowTask,
} from "./projectQueries.ts";
import { checkTransition } from "./workflow.ts";
export function mutateTask(
  db: postgres.Sql,
  { id, user }: ProjectAccess,
  body: unknown,
) {
  const command = taskCommand.parse(body);
  return db.begin(async (tx) => {
    const [project] = await tx<
      ProjectRow[]
    >`select id,counter,revision,settings,doing,review from projects where id=${id} for update`;
    if (!project) fail(404, "projectNotFound");
    await checkWriter(tx, id, user);
    if (
      command.type === "edit" &&
      command.revision !== undefined &&
      command.revision !== project.revision
    )
      fail(409, "settingsChangedReload");
    const num = command.type === "create" ? project.counter + 1 : command.num;
    const old =
      command.type === "create" ? undefined : await workflowTask(tx, id, num);
    if (!old && command.type !== "create") fail(404, "taskNotFound");
    if ("version" in command && command.version !== old?.version)
      fail(409, "taskChangedReopen");
    if ("fields" in command && command.fields.assignee) {
      const [person] = await projectPeople(
        tx,
        id,
        "assignment",
        command.fields.assignee,
      );
      if (!person) fail(400, "invalidAssignee");
    }
    let burnChanged = false;
    let body: string;
    if (command.type === "comment") body = command.text;
    else {
      const status =
        command.type === "move"
          ? command.status
          : (command.fields.status ?? old?.status);
      const config = configOf(project);
      const archived =
        command.type === "move"
          ? old?.archived
          : (command.fields.archived ?? old?.archived);
      if (status === undefined || archived === undefined)
        fail(404, "taskNotFound");
      const { column, extras } = await checkTransition(
        tx,
        id,
        config,
        old,
        status,
        archived,
        command.type === "move" ? {} : command.fields.extras,
      );
      if (old?.sprint) {
        const points =
          command.type === "edit" && command.fields.points !== undefined
            ? command.fields.points
            : old.points;
        const previous = old.archived || old.complete ? 0 : (old.points ?? 0);
        const next = archived || column.complete ? 0 : (points ?? 0);
        burnChanged = previous !== next;
      }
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
      if (command.type === "create") {
        await tx`update projects set counter=${num} where id=${id}`;
        await tx`insert into tasks ${tx({ ...command.fields, extras: tx.json(extras), project: id, num, position: 0 })}`;
        body = "created this task";
      } else {
        const data =
          command.type === "move"
            ? { status }
            : { ...command.fields, extras: tx.json(extras) };
        await tx`update tasks set ${tx(data)},version=version+1 where project=${id} and num=${num}`;
        body =
          status !== old?.status
            ? "moved from " +
              config.columns.find((c) => c.id === old?.status)?.name +
              " to " +
              column.name
            : command.type === "move"
              ? "reordered this task"
              : old?.archived !== archived
                ? command.fields.archived
                  ? "archived this task"
                  : "restored this task"
                : "updated this task";
      }
      if (command.type !== "edit" || old?.status !== status) {
        // The project lock serializes changes to lane order.
        const before = command.type === "move" ? command.before : null;
        const lane = tx`project=${id} and status=${status} and num!=${num}`;
        const [target] =
          before === null
            ? []
            : await tx`select position from tasks where ${lane} and num=${before}`;
        if (before !== null && !target) fail(409, "destinationChanged");
        const [left] =
          await tx`select position from tasks where ${lane} ${target ? tx`and (position,num)<(${target.position},${before})` : tx``} order by position desc,num desc limit 1`;
        const lower = left?.position ?? 0;
        const rank = target
          ? Math.floor((lower + target.position) / 2)
          : lower + 1024;
        if (rank > lower && rank < 2147000000) {
          await tx`update tasks set position=${rank} where project=${id} and num=${num}`;
        } else {
          const rows =
            await tx`select num from tasks where ${lane} order by position,num`;
          const order = rows.map((r) => r.num);
          order.splice(
            before === null ? order.length : order.indexOf(before),
            0,
            num,
          );
          const step = Math.max(
            1,
            Math.min(1024, Math.floor(2147000000 / order.length)),
          );
          await tx`update tasks set position=x.pos*${step}::int from unnest(${order}::int[]) with ordinality as x(n,pos) where project=${id} and num=x.n and position!=x.pos*${step}::int`;
        }
      }
    }
    await tx`insert into activity(project,num,actor,kind,body) values(${id},${num},${user.id},${command.type},${body})`;
    await tx`select pg_notify('filo_board',${id})`;
    if (burnChanged) await recordBurn(tx, id);
    return { num };
  });
}
