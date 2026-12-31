import { lazy, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../packages/contracts/config.ts";
import type { Task } from "../../packages/contracts/tasks.ts";
import { BoardToolbar } from "./board/BoardToolbar.tsx";
import { useBoardFilters } from "./board/useBoardFilters.ts";

import { local } from "./storage.ts";

const Customize = lazy(() =>
  import("./Customize.tsx").then((m) => ({ default: m.Customize })),
);

import { pageLabel } from "./labels.ts";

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
import { selectTasks } from "./board/filters.ts";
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
  const tipKey = `onboard:${user}:${project.id}`;
  const [dismissed, dismiss] = useState(() => !!local.getItem(tipKey));
  const [announcement, announce] = useState("");

  const filters = useBoardFilters(user, project.id, page, mine);
  const { layoutId, agenda, extra, activeFilters, sprint, query, archive } =
    filters;
  const [quick, setQuick] = useState(false);
  const [draft, setDraft] = useState<Task>();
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
    project.role,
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
    return selectTasks(data, {
      query,
      scope,
      backlog,
      archive,
      layout,
      mine,
      user,
      extra,
    });
  }, [data, query, scope, backlog, archive, layout, mine, user, extra]);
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
      setDraft(full);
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

  const add = (
    status: Status,
    template?: Config["templates"][number],
    row = "",
  ) =>
    setDraft({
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
      <BoardToolbar
        {...{
          page,
          filters,
          scope,
          data,
          layout,
          mine,
          backlog,
          viewer,
          indicator,
          add,
        }}
        projectName={project.name}
        defaultStatus={
          backlog
            ? "Backlog"
            : (columns.find((c) => c.id === "Ready")?.id ?? columns[0].id)
        }
        syncAlert={!draft && syncAlert}
        startQuick={(status) => {
          setQuick(true);
          add(status);
        }}
      />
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
        (activeFilters ||
          mine ||
          viewer ||
          archive ||
          query ||
          scope ||
          layout) &&
        !tasks.some((t) => visible.has(t.status)) && (
          <p className="result-notice" role="status">
            {activeFilters || query || scope || layout
              ? t("board.noMatch")
              : archive
                ? t("board.noArchived")
                : mine
                  ? t("board.noAssigned")
                  : t("board.noTasks")}
          </p>
        )}
      {page === "Board" &&
        !dismissed &&
        !viewer &&
        !archive &&
        !data.tasks.length &&
        !query &&
        !scope &&
        !activeFilters &&
        !syncError && (
          <div className="welcome-tip">
            <div>
              <b>{t("ui.first")}</b>
              <p>
                {t("ui.intro")} <span>{t("ui.tip")}</span>
              </p>
            </div>
            <button
              type="button"
              aria-label={t("ui.closeTip")}
              onClick={() => {
                local.setItem(tipKey, "1");
                dismiss(true);
              }}
            >
              ×
            </button>
          </div>
        )}
      {!draft && alert}
      {planning && (
        <>
          <Planning {...props} path={path} />
          <h2 className="planning-work">{t("planning.work")}</h2>
        </>
      )}
      {(list || backlog) && !archive && (
        <p className="view-hint">
          {t(list ? "ui.list" : viewer ? "ui.backlogRead" : "ui.backlog")}
        </p>
      )}
      {agenda ? (
        <Agenda
          tasks={tasks}
          columns={columns}
          code={data.code}
          open={setDraft}
        />
      ) : planning || list || backlog ? (
        <TaskList
          {...props}
          emptyMessage={
            missingResults || syncError
              ? undefined
              : activeFilters || query || scope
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
          open={setDraft}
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
            edit: setDraft,
            warn,
            announce,
          }}
        />
      )}
      {draft && (
        <TaskDrawer
          quick={quick}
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
            edit: (next) => {
              setQuick(false);
              setDraft(next);
            },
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
