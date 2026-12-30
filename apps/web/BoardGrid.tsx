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
import { type CSSProperties, Fragment, type ReactNode, useState } from "react";
import type { Config } from "../../packages/contracts/config.ts";
import type { Snapshot, Task } from "../../packages/contracts/tasks.ts";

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
  const { setNodeRef, isOver } = useDroppable({
    id: `${row}:${status}`,
    data: { status, row },
  });
  return (
    <div ref={setNodeRef} className={`lane ${isOver ? "over" : ""}`}>
      <div className="laneTitle">
        <i style={{ background: stage.color }} />
        {stage.name}
        <small>{count}</small>
        {add && (
          <button
            type="button"
            aria-label={`Add to ${stage.name}`}
            onClick={add}
          >
            <Plus />
          </button>
        )}
      </div>
      {children}
      {add && (
        <button type="button" className="quick" onClick={add}>
          <Plus /> Add task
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
            aria-label={`Move ${task.title}`}
            title="Drag or use arrow keys to move"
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
  group,
  rows,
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
  group: (t: Task) => string;
  rows: string[];
  archive: boolean;
  scope: string;
  busy: boolean;
  viewer: boolean;
  add: (
    status: Status,
    template?: Config["templates"][number],
    row?: string,
  ) => void;
  send: (payload: object) => Promise<boolean>;
  edit: (t: Task) => void;
  warn: (message: string) => void;
  announce: (message: string) => void;
}) {
  const config = data.settings;
  const [moving, drag] = useState<Task>();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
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
          warn(
            "Move within the same swimlane or edit the task to change its group.",
          );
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
        style={{ "--columns": columns.length } as CSSProperties}
      >
        {rows.map((row) => (
          <Fragment key={row}>
            {row && (
              <div className="groupName">
                {data.people.find((p) => p.id === row)?.name ?? row}
              </div>
            )}
            {columns.map((stage) => {
              const status = stage.id;
              const column = tasks.filter(
                (t) => t.status === status && group(t) === row,
              );
              const limit = stage.limit;
              const total = data.tasks.filter(
                (t) => !t.archived && t.status === status,
              ).length;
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
                    const person = data.people.find((p) => p.id === t.assignee);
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
                              t.title +
                                " moved to " +
                                destination.name +
                                (delta
                                  ? ""
                                  : " position " +
                                    (index + (key === "ArrowUp" ? 0 : 2))),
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
                          {t.points != null && ` · ${t.points} pts`}
                        </small>
                        <b>{t.title}</b>
                        {t.parent && (
                          <small>
                            ↳ {data.code}-{t.parent}
                          </small>
                        )}
                        {statuses.has(t.num) && (
                          <span className="runState">
                            ✦{" "}
                            {
                              data.agents.find(
                                (a) => a.id === statuses.get(t.num)?.agent,
                              )?.name
                            }{" "}
                            · {statuses.get(t.num)?.state}
                          </span>
                        )}
                        {config.fields
                          .filter(
                            (f) =>
                              !f.archived &&
                              layout?.show.includes(f.id) &&
                              t.extras[f.id],
                          )
                          .map((f) => (
                            <div key={f.id}>
                              <small>
                                {f.name} ·{" "}
                                {f.kind === "Member"
                                  ? data.people.find(
                                      (p) => p.id === t.extras[f.id],
                                    )?.name
                                  : [t.extras[f.id]].flat().join(", ")}
                              </small>
                            </div>
                          ))}
                        {t.sprint && (
                          <em>
                            {data.sprints.find((s) => s.id === t.sprint)?.name}
                          </em>
                        )}
                        {t.labels
                          .split(",")
                          .filter(Boolean)
                          .map((tag, i) => (
                            <em key={i}>{tag.trim()}</em>
                          ))}
                        <span className="meta">
                          <span className={t.priority}>{t.priority}</span>
                          {t.due && (
                            <>
                              <CalendarDays />
                              <time dateTime={t.due} title={t.due}>
                                <span className="sr-only">
                                  Due {t.due.slice(0, 5)}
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
                            title={person?.name || "Unassigned"}
                          >
                            {person ? (
                              person.name
                                .split(" ")
                                .map((n) => n[0])
                                .join("")
                                .slice(0, 2)
                                .toUpperCase()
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
