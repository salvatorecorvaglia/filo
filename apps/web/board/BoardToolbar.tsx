import { Archive, Plus, Search, X } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../../packages/contracts/config.ts";
import type { Snapshot } from "../../../packages/contracts/tasks.ts";
import { altShortcut, pageLabel, sprintStateLabel } from "../labels.ts";
import { PageHeader } from "../PageHeader.tsx";
import { TaskFilters } from "../TaskFilters.tsx";
import { emptyFilters } from "./filters.ts";
import type { useBoardFilters } from "./useBoardFilters.ts";
export function BoardToolbar({
  page,
  projectName,
  filters,
  scope,
  data,
  layout,
  mine,
  backlog,
  viewer,
  defaultStatus,
  indicator,
  syncAlert,
  add,
  startQuick,
}: {
  page: string;
  projectName: string;
  filters: ReturnType<typeof useBoardFilters>;
  scope: string;
  data: Snapshot;
  layout?: Config["layouts"][number];
  mine: boolean;
  backlog: boolean;
  viewer: boolean;
  defaultStatus: string;
  indicator: ReactNode;
  syncAlert: ReactNode;
  add: (status: string, template?: Config["templates"][number]) => void;
  startQuick: (status: string) => void;
}) {
  const { t } = useTranslation();
  const searchInput = useRef<HTMLInputElement>(null);
  const {
    chooseLayout,
    key,
    agenda,
    chooseView,
    extra,
    setExtra,
    activeFilters,
    setSprint,
    query,
    setQuery,
    archive,
    setArchive,
  } = filters;
  const config = data.settings;
  const canCreate = !viewer && !archive && !scope;
  return (
    <>
      <PageHeader
        title={page === "Board" ? projectName : pageLabel(page, t)}
        indicator={indicator}
      >
        <select
          className="scope"
          value={scope}
          onChange={(e) => setSprint(e.target.value)}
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
        <div className="task-search">
          <Search />
          <input
            ref={searchInput}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                setQuery("");
              }
            }}
            aria-label={t("board.searchAria")}
            placeholder={t("board.searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="clear-search"
              aria-label={t("common.clearSearch")}
              onClick={() => {
                setQuery("");
                searchInput.current?.focus();
              }}
            >
              <X />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-pressed={archive}
          onClick={() => setArchive(!archive)}
        >
          <Archive />
          {archive ? t("board.exitArchive") : t("board.archive")}
        </button>
        {canCreate && (
          <button
            type="button"
            id="create-task"
            className="primary"
            onClick={() => add(defaultStatus)}
          >
            <Plus />
            {t("board.newTask")}
          </button>
        )}
      </PageHeader>
      {((page === "Board" && !!config.layouts.length && !archive) ||
        (canCreate && !!config.templates.length)) && (
        <div className="line" style={{ marginBottom: 14 }}>
          {page === "Board" && !archive && !!config.layouts.length && (
            <select
              className="scope"
              aria-label={t("board.boardLayout")}
              value={layout?.id ?? ""}
              onChange={(e) => {
                chooseLayout(e.target.value);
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
          {canCreate && !!config.templates.length && (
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
                chooseView(view);
              }}
            >
              {t(view === "agenda" ? "agenda.title" : "nav.pages.board")}
            </button>
          ))}
        </fieldset>
      )}
      <div className="view-tools">
        <TaskFilters
          data={data}
          storage={`${key}:views`}
          current={{
            ...extra,
            query,
            sprint: scope,
            archive,
            layout: layout?.id ?? "",
          }}
          mine={mine}
          backlog={backlog}
          apply={({
            person,
            priority,
            status,
            label,
            query,
            sprint,
            archive,
            layout: next,
          }) => {
            setExtra({ person, priority, status, label });
            setQuery(query);
            setSprint(sprint);
            setArchive(archive);
            if (page === "Board" && next !== (layout?.id ?? "")) {
              chooseLayout(next);
            }
          }}
        />
        {canCreate && (
          <button
            className="quick-create"
            type="button"
            id="quick-create"
            onClick={() => startQuick(defaultStatus)}
          >
            {t("ui.quick")} <kbd>{altShortcut("C")}</kbd>
          </button>
        )}
        {syncAlert}

        {(activeFilters || query || scope || layout || archive) && (
          <button
            type="button"
            onClick={() => {
              setExtra(emptyFilters);
              searchInput.current?.focus();
              setQuery("");
              setSprint("");
              setArchive(false);
              if (layout) {
                chooseLayout("");
              }
            }}
          >
            {t("board.clearFilters")}
          </button>
        )}
      </div>
    </>
  );
}
