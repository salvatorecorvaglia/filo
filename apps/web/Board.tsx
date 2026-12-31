import { Archive, Plus, Search } from "lucide-react";
import { lazy, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../packages/contracts/config.ts";
import type { Task } from "../../packages/contracts/tasks.ts";
import { PageHeader } from "./PageHeader.tsx";

const Customize = lazy(() =>
  import("./Customize.tsx").then((m) => ({ default: m.Customize })),
);

import { pageLabel, sprintStateLabel } from "./labels.ts";

const Planning = lazy(() =>
  import("./Planning.tsx").then((m) => ({ default: m.Planning })),
);
const TaskList = lazy(() =>
  import("./TaskList.tsx").then((m) => ({ default: m.TaskList })),
);

import "./board.css";
import "./planning.css";

import { Agenda } from "./Agenda.tsx";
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
  const viewKey = `my-work:${user}:${project.id}`;
  const [agenda, setAgenda] = useState(
    () => mine && localStorage.getItem(viewKey) !== "board",
  );
  const [sprint, filter] = useState(
    () => sessionStorage.getItem(`${key}:sprint`) ?? "",
  );
  const searchInput = useRef<HTMLInputElement>(null);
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
    status,
    busy,
    history,
    missingResults,
    historyPending,
    changeHistory,
    syncError,
    loadedTask,
    saved,
    refresh,
    afterSave,
    send,
    sendPlanning,
  } = useProjectSnapshot(
    path,
    page,
    draft?.num,
    archive || page === "Customize",
    !!query,
  );
  const planning = page === "Planning",
    backlog = page === "Backlog",
    list = page === "List";
  const scope = data?.sprints.some((s) => String(s.id) === sprint)
    ? sprint
    : "";
  const layout =
    page === "Board" && !archive
      ? data?.settings.layouts.find((l) => l.id === layoutId)
      : undefined;
  const columns = useMemo(
    () =>
      data?.settings.columns.filter(
        (c) => !layout || layout.visible.includes(c.id),
      ) ?? [],
    [data, layout],
  );
  const tasks = useMemo(() => {
    if (!data) return [];
    const needle = query.toLowerCase();
    return data.tasks.filter(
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
  }, [data, query, scope, backlog, archive, layout, mine, user]);
  const taskIndex = useMemo(
    () => new Map(data?.tasks.map((task) => [task.num, task])),
    [data],
  );
  useEffect(() => {
    if (
      !draft?.num ||
      draft.description !== undefined ||
      loadedTask !== draft.num
    )
      return;
    const full = taskIndex.get(draft.num);
    if (full?.version === draft.version && full.description !== undefined)
      edit(full);
  }, [draft, loadedTask, taskIndex]);
  const visible = useMemo(() => new Set(columns.map((c) => c.id)), [columns]);
  const indicator = (
    <small className="sync-state" data-state={status}>
      {t(`board.${status}`)}
    </small>
  );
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
        {indicator}
        {syncAlert || (
          <span role="status">
            {t("board.loading", { page: pageLabel(page, t) })}
          </span>
        )}
      </div>
    );

  const props = {
    data,
    busy,
    lead: project.role === "Lead",
    send: sendPlanning,
  };
  if (page === "Customize" && props.lead)
    return (
      <>
        {syncAlert}
        <Customize
          indicator={indicator}
          onDirtyChange={onDirtyChange}
          data={data}
          path={path}
          refresh={afterSave}
        />
      </>
    );
  const config = data.settings;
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
      <PageHeader
        title={page === "Board" ? project.name : pageLabel(page, t)}
        indicator={indicator}
      >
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
            ref={searchInput}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                search("");
              }
            }}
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
      </PageHeader>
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
      {mine && (
        <fieldset className="work-switch" aria-label={t("agenda.view")}>
          {(["agenda", "board"] as const).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={agenda === (view === "agenda")}
              onClick={() => {
                setAgenda(view === "agenda");
                localStorage.setItem(viewKey, view);
              }}
            >
              {t(view === "agenda" ? "agenda.title" : "nav.pages.board")}
            </button>
          ))}
        </fieldset>
      )}
      {!draft && syncAlert}

      {(query || scope || layout || archive) && (
        <button
          type="button"
          onClick={() => {
            searchInput.current?.focus();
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
      {missingResults && !syncError && (
        <p className="result-notice" role="status">
          {t(archive ? "board.loadingArchive" : "board.searching")}
        </p>
      )}
      {!missingResults &&
        !syncError &&
        !planning &&
        !list &&
        !backlog &&
        (mine || viewer || archive || query || scope || layout) &&
        !tasks.some((t) => visible.has(t.status)) && (
          <p className="result-notice" role="status">
            {query || scope || layout
              ? t("board.noMatch")
              : archive
                ? t("board.noArchived")
                : mine
                  ? t("board.noAssigned")
                  : t("board.noTasks")}
          </p>
        )}
      {!draft && alert}
      {planning && (
        <>
          <Planning {...props} />
          <h2 className="planning-work">{t("planning.work")}</h2>
        </>
      )}
      {agenda ? (
        <Agenda tasks={tasks} columns={columns} code={data.code} open={edit} />
      ) : planning || list || backlog ? (
        <TaskList
          {...props}
          emptyMessage={
            missingResults || syncError
              ? undefined
              : query || scope
                ? t("list.noMatching")
                : archive
                  ? t("board.noArchived")
                  : backlog
                    ? t("board.noBacklog")
                    : planning
                      ? t("board.noPlanning")
                      : t("board.noTasks")
          }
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
            data,
            viewer,
            taskIndex,
            history,
            change: changeHistory,
            pending: historyPending,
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
