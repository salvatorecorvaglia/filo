import type postgres from "postgres";
import { taskChanged } from "../../packages/contracts/api.ts";
import { taskCommand } from "../../packages/contracts/tasks.ts";
import { checkSession, checkWriter, type ProjectAccess } from "./access.ts";
import { configOf } from "./customize.ts";
import { fail } from "./errors.ts";
import { recordBurn } from "./planning.ts";
import {
  type ProjectRow,
  projectPeople,
  workflowTask,
} from "./projectQueries.ts";
import { receipt } from "./receipts.ts";
import { positionTask } from "./taskOrder.ts";
import { checkTransition } from "./workflow.ts";
export function mutateTask(
  db: postgres.Sql,
  { id, user, sessionHash }: ProjectAccess,
  body: unknown,
  key?: unknown,
) {
  const command = taskCommand.parse(body);
  return db.begin(async (tx) => {
    const [project] = await tx<
      ProjectRow[]
    >`select id,counter,revision,settings,doing,review from projects where id=${id} for update`;
    if (!project) fail(404, "projectNotFound");
    await checkSession(tx, user, sessionHash);
    await checkWriter(tx, id, user, false, command.type === "comment");
    const operation =
      command.type === "create" || command.type === "comment"
        ? await receipt(tx, id, user.id, key, command, taskChanged)
        : undefined;
    if (operation?.result) return operation.result;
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
    if (command.type === "move" && old?.status === command.status) {
      const [next] =
        await tx`select num from tasks where project=${id} and status=${old.status} and (position,num)>(${old.position},${num}) order by position,num limit 1`;
      if (command.before === num || (next?.num ?? null) === command.before)
        return { num };
    }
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
        const before = command.type === "move" ? command.before : null;
        await positionTask(tx, id, num, status, before);
      }
    }
    await tx`insert into activity(project,num,actor,kind,body) values(${id},${num},${user.id},${command.type},${body})`;
    await tx`select pg_notify('filo_board',${id})`;
    if (burnChanged) await recordBurn(tx, id);
    await operation?.save({ num });
    return { num };
  });
}
