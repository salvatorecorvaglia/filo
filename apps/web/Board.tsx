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
  Archive,
  CalendarDays,
  GripVertical,
  MessageSquare,
  Plus,
  Search,
  UserRound,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { allowed, type Config } from "../../packages/contracts/config.ts";
import {
  priorities,
  projectSnapshot,
  type Snapshot,
  type Task,
} from "../../packages/contracts/tasks.ts";
import { AgentWork, Team } from "./Agents.tsx";
import { api, errorMessage } from "./api.ts";
import { Customize, ExtraFields } from "./Customize.tsx";
import { Extensions } from "./Extensions.tsx";
import { Planning, TaskList } from "./Planning.tsx";
import "./board.css";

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
export function Board({
  project,
  user,
  mine,
  page,
}: {
  project: { id: string; name: string; role: string };
  user: string;
  mine: boolean;
  page: string;
}) {
  const path = `projects/${project.id}`;
  const [data, set] = useState<Snapshot>();
  const [error, warn] = useState("");
  const storageKey = `layout:${user}:${project.id}`;
  const [layoutId, choose] = useState(localStorage.getItem(storageKey) ?? "");
  const [announcement, announce] = useState("");
  const [scope, filter] = useState("");
  const [query, search] = useState("");
  const [archive, show] = useState(false);
  const [live, connect] = useState(false);
  const [busy, wait] = useState(false);
  const [draft, edit] = useState<Task>();
  const [moving, drag] = useState<Task>();
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = useRef<number>(0);
  selected.current = draft?.num ?? 0;
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [syncError, setSyncError] = useState("");
  const [loadedTask, setLoadedTask] = useState(0);
  const saved = useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const viewer = project.role === "Viewer";
  async function refresh() {
    if (!mounted.current) return false;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const task = selected.current;
    try {
      const snapshot = await api(
        path +
          (page === "Extensions" || page === "Agents"
            ? "?library=1"
            : "?view=" +
              (page === "Planning" ? "planning" : "board") +
              (selected.current ? `&task=${selected.current}` : "")),
        undefined,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      );
      if (controller.signal.aborted) return false;
      set(projectSnapshot.parse(snapshot));
      setLoadedTask(task);
      setSyncError("");
      saved.current = false;
      return true;
    } catch (e) {
      if (!controller.signal.aborted) setSyncError(errorMessage(e));
      return false;
    } finally {
      if (request.current === controller) request.current = null;
    }
  }
  useEffect(() => {
    if (draft?.num) void refresh();
    else {
      setLoadedTask(0);
      if (request.current && !selected.current) void refresh();
    }
  }, [draft?.num]);
  useEffect(() => {
    mounted.current = true;
    let pending = 0;
    let stopped = false,
      timer: number,
      socket: WebSocket;
    function start() {
      socket = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/v1/" +
          path +
          "/live",
      );
      socket.onopen = () => connect(true);
      socket.onmessage = () => {
        if (!pending && !stopped)
          pending = window.setTimeout(() => {
            pending = 0;
            void refresh();
          }, 100);
      };
      socket.onclose = () => {
        connect(false);
        if (!stopped) {
          void refresh();
          timer = window.setTimeout(start, 5000);
        }
      };
    }
    void refresh();
    start();
    window.addEventListener("focus", refresh);
    return () => {
      stopped = true;
      mounted.current = false;
      request.current?.abort();
      clearTimeout(timer);
      clearTimeout(pending);
      socket.close();
      window.removeEventListener("focus", refresh);
    };
  }, [path]);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!draft || !panel) return;
    const opener = document.activeElement;
    panel.showModal();
    return () => {
      panel.close();
      // React may reset focus during the commit that removes the dialog.
      queueMicrotask(() => {
        if (opener instanceof HTMLElement && opener.isConnected && !panel.open)
          opener.focus();
      });
    };
  }, [!!draft]);
  async function afterSave() {
    saved.current = true;
    await refresh();
  }
  async function send(payload: object, planning = false) {
    wait(true);
    warn("");
    try {
      await api(path + (planning ? "/planning" : ""), payload);
      await afterSave();
      return true;
    } catch (e) {
      warn(errorMessage(e));
      return false;
    } finally {
      wait(false);
    }
  }
  const syncAlert = syncError && (
    <div role="alert">
      {saved.current ? "Saved. Displayed data may be outdated. " : ""}
      <span>{syncError}</span>{" "}
      <button type="button" onClick={() => void refresh()}>
        Retry refresh
      </button>
    </div>
  );
  if (!data)
    return <div className="content">{syncAlert || "Loading board…"}</div>;
  const planning = page === "Planning",
    backlog = page === "Backlog",
    list = page === "List";
  const props = {
    data,
    busy,
    lead: project.role === "Lead",
    send: (a: object) => send(a, true),
  };
  const agentProps = {
    data,
    viewer,
    lead: props.lead,
    path,
    refresh: afterSave,
    reviewReady: !syncError,
  };
  if (page === "Agents")
    return (
      <>
        {syncAlert}
        <Team {...agentProps} />
      </>
    );
  if (page === "Extensions")
    return (
      <>
        {syncAlert}
        <Extensions
          data={data}
          project={project.name}
          lead={props.lead}
          path={path}
          refresh={afterSave}
        />
      </>
    );
  if (page === "Customize" && props.lead)
    return (
      <>
        {syncAlert}
        <Customize data={data} path={path} refresh={afterSave} />
      </>
    );
  const config = data.settings;
  const layout =
    page === "Board" && !archive
      ? config.layouts.find((l) => l.id === layoutId)
      : undefined;
  const columns = config.columns.filter(
    (c) => !layout || layout.visible.includes(c.id),
  );
  const group = (t: Task) =>
    layout?.group === "Priority"
      ? t.priority
      : layout?.group === "Assignee"
        ? (t.assignee ?? "Unassigned")
        : "";
  const tasks = data.tasks.filter(
    (t) =>
      (!backlog || t.status === "Backlog") &&
      (!scope || t.sprint === Number(scope)) &&
      t.archived === archive &&
      (!layout ||
        layout.priority === "All" ||
        layout.priority === t.priority) &&
      (!(mine || layout?.mine) || t.assignee === user) &&
      [t.title, t.labels, t.description, `${data.code}-${t.num}`]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const rows = Array.from(
    new Set(
      tasks.filter((t) => columns.some((c) => c.id === t.status)).map(group),
    ),
  );
  if (!rows.length) rows.push("");
  if (layout?.group === "Priority")
    rows.sort(
      (a, b) =>
        priorities.indexOf(b as Task["priority"]) -
        priorities.indexOf(a as Task["priority"]),
    );
  const add = (
    status: Status,
    template?: Config["templates"][number],
    row = "",
  ) =>
    edit({
      num: 0,
      complete: false,
      extras: {},
      sprint: null,
      version: 0,
      title: template?.title ?? "",
      description: template?.description ?? "",
      priority:
        layout?.group === "Priority" && row
          ? (row as Task["priority"])
          : (template?.priority ??
            (layout && layout.priority !== "All" ? layout.priority : "Medium")),
      status,
      labels: template?.labels ?? "",
      due: null,
      assignee:
        layout?.group === "Assignee" && row
          ? row === "Unassigned"
            ? null
            : row
          : mine || layout?.mine
            ? user
            : null,
      archived: false,
    });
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
  const latest = data.tasks.find((t) => t.num === draft?.num);
  const alert = error && <p role="alert">{error}</p>;
  return (
    <div className="board">
      <span className="sr-only" id="move-help">
        Left and right move between columns. Up and down change order. Enter
        opens the task.
      </span>
      <span className="sr-only" role="status">
        {announcement}
      </span>
      <div className="toolbar">
        <h1>{page === "Board" ? project.name : page}</h1>
        <small>{live ? "● Live" : "Connecting…"}</small>
        <select
          className="scope"
          value={scope}
          onChange={(e) => filter(e.target.value)}
          aria-label="Sprint filter"
        >
          <option value="">All sprints</option>
          {data.sprints.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.state}
            </option>
          ))}
        </select>
        <label>
          <Search />
          <input
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <button
          type="button"
          aria-pressed={archive}
          onClick={() => show(!archive)}
        >
          <Archive />
          {archive ? "Exit archive" : "Archive"}
        </button>
        {!viewer && !archive && !scope && (
          <button
            type="button"
            className="primary"
            onClick={() =>
              add(
                backlog
                  ? "Backlog"
                  : columns.some((c) => c.id === "Ready")
                    ? "Ready"
                    : columns[0].id,
              )
            }
          >
            <Plus />
            New task
          </button>
        )}
      </div>
      {((page === "Board" && !!config.layouts.length && !archive) ||
        (!viewer && !archive && !scope && !!config.templates.length)) && (
        <div className="line" style={{ marginBottom: 14 }}>
          {page === "Board" && !archive && !!config.layouts.length && (
            <select
              className="scope"
              aria-label="Board layout"
              value={layout?.id ?? ""}
              onChange={(e) => {
                choose(e.target.value);
                localStorage.setItem(storageKey, e.target.value);
              }}
            >
              <option value="">All columns</option>
              {config.layouts.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
          {!viewer && !archive && !scope && !!config.templates.length && (
            <select
              className="scope"
              aria-label="Create from template"
              value=""
              onChange={(e) => {
                const t = config.templates.find((x) => x.id === e.target.value);
                if (t) add(t.status, t);
              }}
            >
              <option value="">From template…</option>
              {config.templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {!draft && syncAlert}
      {!draft && alert}
      {planning && (
        <>
          <Planning {...props} />
          <AgentWork {...agentProps} />
        </>
      )}
      {planning || list || backlog ? (
        <TaskList
          {...props}
          tasks={tasks}
          open={edit}
          backlog={backlog}
          locked={viewer || archive}
          move={(t, before, status = "Backlog") =>
            send({
              type: "move",
              num: t.num,
              version: t.version,
              status,
              before,
            })
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={(args) =>
            pointerWithin(args).sort(
              (a, b) =>
                Number(typeof b.id === "number") -
                Number(typeof a.id === "number"),
            )
          }
          onDragStart={({ active }) =>
            drag(tasks.find((t) => t.num === active.id))
          }
          onDragCancel={() => drag(undefined)}
          onDragEnd={({ over }) => {
            drag(undefined);
            if (!moving || !over) return;
            const before = tasks.find((t) => t.num === over.id);
            if (
              group(moving) !==
              (before ? group(before) : over.data.current?.row)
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
                        const person = data.people.find(
                          (p) => p.id === t.assignee,
                        );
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
                                (key === "ArrowDown" &&
                                  index === column.length - 1)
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
                                document
                                  .getElementById(`grip-${t.num}`)
                                  ?.focus(),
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
                                {
                                  data.sprints.find((s) => s.id === t.sprint)
                                    ?.name
                                }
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
                                  {t.due.slice(5)}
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
      )}
      {draft && (
        <dialog
          aria-label="Task details"
          ref={dialog}
          onCancel={() => edit(undefined)}
        >
          <div className="toolbar">
            <b>{draft.num ? `${data.code}-${draft.num}` : "New task"}</b>
            <button
              type="button"
              aria-label="Close"
              onClick={() => edit(undefined)}
            >
              <X />
            </button>
          </div>
          <form
            key={`${draft.num}-${draft.version}`}
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const values = Object.fromEntries(form);
              const extras = Object.fromEntries(
                config.fields
                  .filter((f) => !f.archived)
                  .map((f) => [
                    f.id,
                    f.kind === "Multi-select"
                      ? form.getAll(f.id)
                      : (form.get(f.id) ?? ""),
                  ]),
              );
              const toggle =
                (e.nativeEvent as SubmitEvent).submitter?.id === "archive";
              const fields = {
                ...values,
                extras,
                points: values.points ? Number(values.points) : null,
                assignee: values.assignee || null,
                due: values.due || null,
                archived: toggle ? !draft.archived : draft.archived,
              };
              if (
                await send({
                  type: draft.num ? "edit" : "create",
                  fields,
                  num: draft.num,
                  version: draft.version,
                })
              )
                edit(undefined);
            }}
          >
            <fieldset disabled={viewer || busy}>
              <label>
                Title
                <input
                  autoFocus
                  required
                  maxLength={180}
                  defaultValue={draft.title}
                  name="title"
                />
              </label>
              <div className="pair">
                {(["status", "priority"] as const).map((field) => (
                  <label key={field}>
                    {field === "status" ? "Status" : "Priority"}
                    <select name={field} defaultValue={draft[field]}>
                      {field === "status"
                        ? config.columns.map((c) => (
                            <option
                              key={c.id}
                              value={c.id}
                              disabled={
                                !!draft.num &&
                                !allowed(config, draft.status, c.id)
                              }
                            >
                              {c.name}
                            </option>
                          ))
                        : priorities.map((v) => <option key={v}>{v}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <ExtraFields data={data} task={draft} />
              <label>
                Story points
                <input
                  name="points"
                  type="number"
                  min="0"
                  max="999"
                  placeholder="Unestimated"
                  defaultValue={draft.points ?? ""}
                />
              </label>
              <label>
                Description
                <textarea
                  name="description"
                  rows={4}
                  maxLength={4000}
                  defaultValue={draft.description}
                />
              </label>
              <div className="pair">
                <label>
                  Assignee
                  <select name="assignee" defaultValue={draft.assignee ?? ""}>
                    <option value="">Unassigned</option>
                    {data.people
                      .filter(
                        (p) =>
                          p.id === draft.assignee ||
                          !data.agents.some(
                            (a) =>
                              a.id === p.id &&
                              (!a.enabled || a.mode === "Planning"),
                          ),
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Due date
                  <input
                    type="date"
                    name="due"
                    defaultValue={draft.due ?? ""}
                  />
                </label>
              </div>
              <label>
                Labels
                <input
                  name="labels"
                  placeholder="Design, Research"
                  maxLength={120}
                  defaultValue={draft.labels}
                />
              </label>
              {!viewer && (
                <div className="row">
                  <button type="submit">
                    {draft.num ? "Save changes" : "Create task"}
                  </button>
                  {!!draft.num && (
                    <button type="submit" id="archive">
                      {draft.archived ? "Restore" : "Archive"}
                    </button>
                  )}
                </div>
              )}
            </fieldset>
          </form>
          {syncAlert}
          {alert}
          {latest && latest.version !== draft.version && (
            <button
              type="button"
              onClick={() => {
                edit(latest);
                warn("");
              }}
            >
              Changed elsewhere · Load latest and discard edits
            </button>
          )}
          {!!draft.num && (
            <>
              {!syncError && loadedTask !== draft.num && (
                <div role="status">Loading task details…</div>
              )}
              {latest && (
                <AgentWork
                  {...agentProps}
                  reviewReady={!syncError && loadedTask === draft.num}
                  task={latest}
                />
              )}
              {data.tasks
                .filter((t) => t.parent === draft.num)
                .map((t) => (
                  <div key={t.num}>
                    ↳ {data.code}-{t.num} · {t.title}
                  </div>
                ))}
              <h3>Activity</h3>
              {!viewer && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    if (
                      await send({
                        type: "comment",
                        num: draft.num,
                        text: new FormData(form).get("text"),
                      })
                    )
                      form.reset();
                  }}
                >
                  <textarea
                    aria-label="Comment"
                    name="text"
                    required
                    maxLength={2000}
                    placeholder="Write a comment or start with @Ada …"
                  />
                  <button type="submit" disabled={busy}>
                    Comment
                  </button>
                </form>
              )}
              {data.activity
                .filter((a) => a.num === draft.num)
                .map((a) => (
                  <div key={a.id} className="event">
                    <b>{a.name}</b>{" "}
                    <small>{new Date(a.created).toLocaleString()}</small>
                    <div>{a.body}</div>
                  </div>
                ))}
            </>
          )}
        </dialog>
      )}
    </div>
  );
}
