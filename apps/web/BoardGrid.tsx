import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CalendarDays, MessageSquare, UserRound } from "lucide-react";
import { type CSSProperties, Fragment, memo, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../packages/contracts/config.ts";
import type {
  Snapshot,
  Task,
  TaskCommand,
} from "../../packages/contracts/tasks.ts";
import { Card, Lane } from "./BoardLane.tsx";
import { activeTotals, indexLanes } from "./boardIndex.ts";
import { avatarInitials, priorityLabel, stageLabel } from "./labels.ts";

type Status = Task["status"];

export const BoardGrid = memo(function BoardGrid({
  data,
  tasks,
  layout,
  columns,
  archive,
  scope,
  busy,
  viewer,
  add,
  send,
  edit,
  warn,
  announce,
}: {
  data: Snapshot;
  tasks: Task[];
  layout?: Config["layouts"][number];
  columns: Config["columns"];
  archive: boolean;
  scope: string;
  busy: boolean;
  viewer: boolean;
  add: (
    status: Status,
    template?: Config["templates"][number],
    row?: string,
  ) => void;
  send: (payload: TaskCommand) => Promise<boolean>;
  edit: (t: Task) => void;
  warn: (message: string) => void;
  announce: (message: string) => void;
}) {
  const { t: tr } = useTranslation();
  const config = data.settings;
  const [folded, fold] = useState<string[]>([]);
  const expanded = columns.filter((c) => !folded.includes(c.id));
  const [moving, drag] = useState<Task>();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const { lanes, group, rows } = useMemo(
    () => indexLanes(tasks, columns, layout?.group),
    [tasks, columns, layout?.group],
  );
  const { totals, people, fieldPeople, sprints } = useMemo(
    () => ({
      totals: activeTotals(data.tasks),
      fieldPeople: new Map(
        (data.fieldPeople ?? data.people).map((p) => [p.id, p]),
      ),
      people: new Map(data.people.map((p) => [p.id, p])),
      sprints: new Map(data.sprints.map((s) => [s.id, s.name])),
    }),
    [data],
  );
  const fields = config.fields.filter(
    (f) => !f.archived && layout?.show.includes(f.id),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) =>
        pointerWithin(args).sort(
          (a, b) =>
            Number(typeof b.id === "number") - Number(typeof a.id === "number"),
        )
      }
      onDragStart={({ active }) => drag(tasks.find((t) => t.num === active.id))}
      onDragCancel={() => drag(undefined)}
      onDragEnd={({ over }) => {
        drag(undefined);
        if (!moving || !over || over.id === moving.num) return;
        const before = tasks.find((t) => t.num === over.id);
        if (
          group(moving) !== (before ? group(before) : over.data.current?.row)
        ) {
          warn(tr("grid.sameLane"));
          return;
        }
        const status = before?.status ?? over.data.current?.status;
        if (status === moving.status) {
          const lane = data.tasks.filter((task) => task.status === status);
          const index = lane.findIndex((task) => task.num === moving.num);
          if (index >= 0 && lane[index + 1]?.num === before?.num) return;
        }
        void send({
          type: "move",
          num: moving.num,
          version: moving.version,
          status,
          before: before?.num ?? null,
        });
      }}
    >
      <div
        className={`lanes ${layout?.compact ? "compact" : ""}`}
        data-large={tasks.length >= 250 || undefined}
        style={
          {
            gridTemplateColumns: columns
              .map((c) =>
                folded.includes(c.id)
                  ? "48px"
                  : "var(--lane-size, minmax(180px, 1fr))",
              )
              .join(" "),
          } as CSSProperties
        }
      >
        {rows.map((row) => (
          <Fragment key={row}>
            {row && (
              <div className="groupName">
                {layout?.group === "Priority"
                  ? priorityLabel(row, tr)
                  : layout?.group === "Assignee" && row === "Unassigned"
                    ? tr("enums.unassignedPlural")
                    : (people.get(row)?.name ?? row)}
              </div>
            )}
            {columns.map((stage) => {
              const status = stage.id;
              const column = lanes.get(row)?.get(status) ?? [];
              const limit = stage.limit;
              const total = totals.get(status) ?? 0;
              return (
                <Lane
                  key={status}
                  folded={folded.includes(status)}
                  toggle={() =>
                    fold((old) =>
                      old.includes(status)
                        ? old.filter((id) => id !== status)
                        : [...old, status],
                    )
                  }
                  stage={stage}
                  row={row}
                  status={status}
                  count={
                    limit && !archive ? (
                      <span className={total >= limit ? "excess" : ""}>
                        {total}/{limit}
                      </span>
                    ) : (
                      column.length
                    )
                  }
                  add={
                    viewer || archive || scope
                      ? undefined
                      : () => add(status, undefined, row)
                  }
                >
                  {column.map((t, index) => {
                    const person = t.assignee
                      ? people.get(t.assignee)
                      : undefined;
                    const count = t.comments ?? 0;
                    return (
                      <Card
                        task={t}
                        moveKey={async (key) => {
                          const delta =
                            key === "ArrowLeft"
                              ? -1
                              : key === "ArrowRight"
                                ? 1
                                : 0;
                          const destination =
                            expanded[expanded.indexOf(stage) + delta];
                          if (
                            !destination ||
                            (key === "ArrowUp" && !index) ||
                            (key === "ArrowDown" && index === column.length - 1)
                          )
                            return;
                          const before = delta
                            ? null
                            : (column[index + (key === "ArrowUp" ? -1 : 2)]
                                ?.num ?? null);
                          if (
                            await send({
                              type: "move",
                              num: t.num,
                              version: t.version,
                              status: destination.id,
                              before,
                            })
                          ) {
                            announce(
                              delta
                                ? tr("grid.movedTo", {
                                    title: t.title,
                                    stage: stageLabel(destination, tr),
                                  })
                                : tr("grid.movedPosition", {
                                    title: t.title,
                                    stage: stageLabel(destination, tr),
                                    position:
                                      index + (key === "ArrowUp" ? 0 : 2),
                                  }),
                            );
                          }
                          requestAnimationFrame(() =>
                            document.getElementById(`grip-${t.num}`)?.focus(),
                          );
                        }}
                        key={t.num}
                        open={() => edit(t)}
                        locked={viewer || archive || busy}
                      >
                        <small>
                          {data.code}-{t.num}
                          {t.points != null &&
                            ` · ${tr("common.points", { value: t.points })}`}
                        </small>
                        <b>{t.title}</b>
                        {fields
                          .filter((f) => t.extras[f.id])
                          .map((f) => (
                            <div key={f.id}>
                              <small>
                                {f.name} ·{" "}
                                {f.kind === "Member"
                                  ? fieldPeople.get(String(t.extras[f.id]))
                                      ?.name
                                  : [t.extras[f.id]].flat().join(", ")}
                              </small>
                            </div>
                          ))}
                        {t.sprint && <em>{sprints.get(t.sprint)}</em>}
                        {t.labels
                          .split(",")
                          .filter(Boolean)
                          .map((tag, i) => (
                            // biome-ignore lint/suspicious/noArrayIndexKey: Labels may repeat and render as stateless text.
                            <em key={i}>{tag.trim()}</em>
                          ))}
                        <span className="meta">
                          <span className={t.priority}>
                            {priorityLabel(t.priority, tr)}
                          </span>
                          {t.due && (
                            <>
                              <CalendarDays />
                              <time dateTime={t.due} title={t.due}>
                                <span className="sr-only">
                                  {tr("grid.due", { date: t.due.slice(0, 5) })}
                                </span>
                                {t.due.slice(5)}
                              </time>
                            </>
                          )}
                          {!!count && (
                            <>
                              <MessageSquare />
                              {count}
                            </>
                          )}
                          <span
                            className="avatar"
                            title={person?.name || tr("enums.unassigned")}
                          >
                            {person ? (
                              avatarInitials(person.name)
                            ) : (
                              <UserRound />
                            )}
                          </span>
                        </span>
                      </Card>
                    );
                  })}
                </Lane>
              );
            })}
          </Fragment>
        ))}{" "}
      </div>
      <DragOverlay>
        {moving && <div className="card floating">{moving.title}</div>}
      </DragOverlay>
    </DndContext>
  );
});
