import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  CalendarDays,
  GripVertical,
  MessageSquare,
  Plus,
  UserRound,
} from "lucide-react";
import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../packages/contracts/config.ts";
import type {
  Snapshot,
  Task,
  TaskCommand,
} from "../../packages/contracts/tasks.ts";
import { activeTotals, indexLanes } from "./boardIndex.ts";
import {
  avatarInitials,
  priorityLabel,
  runStateLabel,
  stageLabel,
} from "./labels.ts";

type Status = Task["status"];

function Lane({
  status,
  stage,
  row,
  children,
  count,
  add,
}: {
  status: Status;
  row: string;
  stage: Config["columns"][number];
  children: ReactNode;
  count: ReactNode;
  add?: () => void;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id: `${row}:${status}`,
    data: { status, row },
  });
  const stageName = stageLabel(stage, t);
  return (
    <div ref={setNodeRef} className={`lane ${isOver ? "over" : ""}`}>
      <div className="laneTitle">
        <i style={{ background: stage.color }} />
        {stageName}
        <small>{count}</small>
        {add && (
          <button
            type="button"
            aria-label={t("grid.addTo", { stage: stageName })}
            onClick={add}
          >
            <Plus />
          </button>
        )}
      </div>
      {children}
      {add && (
        <button type="button" className="quick" onClick={add}>
          <Plus /> {t("grid.addTask")}
        </button>
      )}
    </div>
  );
}
function Card({
  task,
  open,
  locked,
  moveKey,
  children,
}: {
  task: Task;
  open: () => void;
  locked: boolean;
  moveKey: (key: string) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const drag = useDraggable({ id: task.num, disabled: locked });
  const drop = useDroppable({ id: task.num, disabled: drag.isDragging });
  return (
    <div ref={drop.setNodeRef} className={`slot ${drop.isOver ? "over" : ""}`}>
      <div
        ref={drag.setNodeRef}
        className="card"
        style={{ opacity: drag.isDragging ? 0.35 : 1 }}
      >
        <button type="button" className="details" onClick={open}>
          {children}
        </button>
        {!locked && (
          <button
            type="button"
            className="grip"
            id={`grip-${task.num}`}
            aria-label={t("grid.move", { title: task.title })}
            title={t("grid.moveHint")}
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
            {...drag.attributes}
            {...drag.listeners}
            aria-describedby="move-help"
            onKeyDown={(event) => {
              if (
                ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                  event.key,
                )
              ) {
                event.preventDefault();
                moveKey(event.key);
              }
            }}
            onClick={(event) => {
              if (event.detail === 0) open();
            }}
          >
            <GripVertical />
          </button>
        )}
      </div>
    </div>
  );
}
export function BoardGrid({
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
  const [moving, drag] = useState<Task>();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const { lanes, group, rows } = useMemo(
    () => indexLanes(tasks, columns, layout?.group),
    [tasks, columns, layout?.group],
  );
  const { statuses, totals, people, fieldPeople, sprints, agents } =
    useMemo(() => {
      const statuses = new Map<number, Snapshot["runs"][number]>();
      const versions = new Map(data.tasks.map((t) => [t.num, t.version]));
      for (const r of data.runs)
        if (
          r.num &&
          !statuses.has(r.num) &&
          (r.state === "working" ||
            r.state === "queued" ||
            (r.state === "review" && versions.get(r.num) === r.version))
        )
          statuses.set(r.num, r);

      return {
        statuses,
        totals: activeTotals(data.tasks),
        fieldPeople: new Map(
          (data.fieldPeople ?? data.people).map((p) => [p.id, p]),
        ),
        people: new Map(data.people.map((p) => [p.id, p])),
        sprints: new Map(data.sprints.map((s) => [s.id, s.name])),
        agents: new Map(data.agents.map((a) => [a.id, a.name])),
      };
    }, [data]);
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
        if (!moving || !over) return;
        const before = tasks.find((t) => t.num === over.id);
        if (
          group(moving) !== (before ? group(before) : over.data.current?.row)
        ) {
          warn(tr("grid.sameLane"));
          return;
        }
        void send({
          type: "move",
          num: moving.num,
          version: moving.version,
          status: before?.status ?? over.data.current?.status,
          before: before?.num ?? null,
        });
      }}
    >
      <div
        className={`lanes ${layout?.compact ? "compact" : ""}`}
        data-large={tasks.length >= 250 || undefined}
        style={{ "--columns": columns.length } as CSSProperties}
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
                    const run = statuses.get(t.num);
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
                            columns[columns.indexOf(stage) + delta];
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
                        {t.parent && (
                          <small>
                            ↳ {data.code}-{t.parent}
                          </small>
                        )}
                        {run && (
                          <span className="runState">
                            ✦ {agents.get(run.agent)} ·{" "}
                            {runStateLabel(run.state, tr)}
                          </span>
                        )}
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
}
