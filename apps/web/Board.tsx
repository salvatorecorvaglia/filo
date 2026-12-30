import { Archive, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../packages/contracts/config.ts";
import type { Task } from "../../packages/contracts/tasks.ts";
import { Team } from "./Agents.tsx";
import { AgentWork } from "./AgentWork.tsx";
import { Customize } from "./Customize.tsx";
import { Extensions } from "./Extensions.tsx";
import { pageLabel, sprintStateLabel } from "./labels.ts";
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
  const { t } = useTranslation();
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
    history,
    historyPending,
    changeHistory,
    syncError,
    loadedTask,
    saved,
    refresh,
    afterSave,
    send,
  } = useProjectSnapshot(path, page, draft?.num);
  const syncAlert = syncError && (
    <div role="alert">
      {saved ? `${t("board.savedOutdated")} ` : ""}
      <span>{syncError}</span>{" "}
      <button type="button" onClick={() => void refresh()}>
        {t("board.retryRefresh")}
      </button>
    </div>
  );
  if (!data)
    return (
      <div className="content">
        {syncAlert || (
          <span role="status">
            {t("board.loading", { page: pageLabel(page, t) })}
          </span>
        )}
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
        <Team
          {...agentProps}
          history={history}
          pending={historyPending}
          change={changeHistory}
        />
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
  const needle = query.toLowerCase();
  const visible = new Set(columns.map((c) => c.id));
  const tasks = data.tasks.filter(
    (t) =>
      (!backlog || t.status === "Backlog") &&
      (!scope || t.sprint === Number(scope)) &&
      t.archived === archive &&
      (!layout ||
        layout.priority === "All" ||
        layout.priority === t.priority) &&
      (!(mine || layout?.mine) || t.assignee === user) &&
      (!needle ||
        [t.title, t.labels, t.description, `${data.code}-${t.num}`]
          .join(" ")
          .toLowerCase()
          .includes(needle)),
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
        {t("board.moveHelp")}
      </span>
      <span className="sr-only" role="status">
        {announcement}
      </span>
      <div className="toolbar">
        <h1>{page === "Board" ? project.name : pageLabel(page, t)}</h1>
        <small>{live ? t("board.live") : t("board.connecting")}</small>
        <select
          className="scope"
          value={scope}
          onChange={(e) => filter(e.target.value)}
          aria-label={t("board.sprintFilter")}
        >
          <option value="">{t("board.allSprints")}</option>
          {data.sprints.map((s) => (
            <option key={s.id} value={s.id}>
              {t("board.sprintState", {
                name: s.name,
                state: sprintStateLabel(s.state, t),
              })}
            </option>
          ))}
        </select>
        <label>
          <Search />
          <input
            aria-label={t("board.searchAria")}
            placeholder={t("board.searchPlaceholder")}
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
          {archive ? t("board.exitArchive") : t("board.archive")}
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
            {t("board.newTask")}
          </button>
        )}
      </div>
      {((page === "Board" && !!config.layouts.length && !archive) ||
        (!viewer && !archive && !scope && !!config.templates.length)) && (
        <div className="line" style={{ marginBottom: 14 }}>
          {page === "Board" && !archive && !!config.layouts.length && (
            <select
              className="scope"
              aria-label={t("board.boardLayout")}
              value={layout?.id ?? ""}
              onChange={(e) => {
                choose(e.target.value);
                localStorage.setItem(storageKey, e.target.value);
              }}
            >
              <option value="">{t("board.allColumns")}</option>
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
              aria-label={t("board.createFromTemplate")}
              value=""
              onChange={(e) => {
                const t = config.templates.find((x) => x.id === e.target.value);
                if (t) add(t.status, t);
              }}
            >
              <option value="">{t("board.fromTemplate")}</option>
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
          {t("board.clearFilters")}
        </button>
      )}
      {!planning &&
        !list &&
        !backlog &&
        !tasks.some((t) => visible.has(t.status)) && (
          <p role="status">
            {query || scope || layout
              ? t("board.noMatch")
              : archive
                ? t("board.noArchived")
                : t("board.noTasks")}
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
