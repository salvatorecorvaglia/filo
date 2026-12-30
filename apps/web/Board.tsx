import { Archive, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import type { Config } from "../../packages/contracts/config.ts";
import { priorities, type Task } from "../../packages/contracts/tasks.ts";
import { Team } from "./Agents.tsx";
import { AgentWork } from "./AgentWork.tsx";
import { Customize } from "./Customize.tsx";
import { Extensions } from "./Extensions.tsx";
import { Planning, TaskList } from "./Planning.tsx";
import "./board.css";

import { BoardGrid } from "./BoardGrid.tsx";
import { TaskDrawer } from "./TaskDrawer.tsx";
import { useProjectSnapshot } from "./useProjectSnapshot.ts";

type Status = Task["status"];
export function Board({
  onDirtyChange,
  project,
  user,
  mine,
  page,
}: {
  onDirtyChange: (dirty: boolean) => void;
  project: { id: string; name: string; role: string };
  user: string;
  mine: boolean;
  page: string;
}) {
  const path = `projects/${project.id}`;
  const storageKey = `layout:${user}:${project.id}`;
  const [layoutId, choose] = useState(
    () => localStorage.getItem(storageKey) ?? "",
  );
  const [announcement, announce] = useState("");

  const key = `filters:${user}:${project.id}:${page}`;
  const [sprint, filter] = useState(
    () => sessionStorage.getItem(`${key}:sprint`) ?? "",
  );
  const [query, search] = useState(
    () => sessionStorage.getItem(`${key}:query`) ?? "",
  );
  const [archive, show] = useState(
    () => sessionStorage.getItem(`${key}:archive`) === "true",
  );
  useEffect(() => {
    sessionStorage.setItem(`${key}:sprint`, sprint);
    sessionStorage.setItem(`${key}:query`, query);
    sessionStorage.setItem(`${key}:archive`, String(archive));
  }, [key, sprint, query, archive]);
  const [draft, edit] = useState<Task>();
  const viewer = project.role === "Viewer";

  const {
    data,
    error,
    warn,
    live,
    busy,
    syncError,
    loadedTask,
    saved,
    refresh,
    afterSave,
    send,
  } = useProjectSnapshot(path, page, draft?.num);
  const syncAlert = syncError && (
    <div role="alert">
      {saved ? "Saved. Displayed data may be outdated. " : ""}
      <span>{syncError}</span>{" "}
      <button type="button" onClick={() => void refresh()}>
        Retry refresh
      </button>
    </div>
  );
  if (!data)
    return (
      <div className="content">
        {syncAlert || <span role="status">Loading {page}…</span>}
      </div>
    );

  const scope = data.sprints.some((s) => String(s.id) === sprint) ? sprint : "";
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
        <Customize
          onDirtyChange={onDirtyChange}
          data={data}
          path={path}
          refresh={afterSave}
        />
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

      {(query || scope || layout || archive) && (
        <button
          type="button"
          onClick={() => {
            search("");
            filter("");
            show(false);
            if (layout) {
              choose("");
              localStorage.removeItem(storageKey);
            }
          }}
        >
          Clear filters
        </button>
      )}
      {!planning &&
        !tasks.some(
          (t) => list || backlog || columns.some((c) => c.id === t.status),
        ) && (
          <p role="status">
            {query || scope || layout
              ? "No tasks match these filters."
              : archive
                ? "No archived tasks."
                : "No tasks here yet."}
          </p>
        )}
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
        <BoardGrid
          {...{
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
          }}
        />
      )}
      {draft && (
        <TaskDrawer
          {...{
            draft,
            agentProps,
            send,
            alert,
            syncAlert,
            edit,
            warn,
            loadedTask,
            syncError,
            busy,
          }}
        />
      )}
    </div>
  );
}
