import { ArrowRight, CalendarDays, Columns3, ListChecks } from "lucide-react";
import { useTranslation } from "react-i18next";
import { localeFor } from "./labels.ts";
import { useProjectSnapshot } from "./useProjectSnapshot.ts";

export function ProjectDashboard({
  project,
  user,
  openPage,
}: {
  project: string;
  user: string;
  openPage: (page: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { data, syncError, refresh, status } = useProjectSnapshot(
    `projects/${project}`,
    "Board",
  );
  if (syncError)
    return (
      <div role="alert">
        {syncError}{" "}
        <button type="button" onClick={() => void refresh()}>
          {t("board.retryRefresh")}
        </button>
      </div>
    );
  if (!data) return <p role="status">{t("auth.opening")}</p>;
  const open = data.tasks.filter((task) => !task.complete && !task.archived);
  const mine = open.filter((task) => task.assignee === user);
  const due = mine
    .flatMap((task) =>
      task.due ? [{ num: task.num, title: task.title, date: task.due }] : [],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.num - b.num)
    .slice(0, 4);
  const sprint = data.sprints.find((s) => s.state === "active");
  const format = new Intl.DateTimeFormat(
    localeFor(i18n.resolvedLanguage ?? "it"),
    { dateStyle: "medium", timeZone: "UTC" },
  );
  return (
    <>
      {status === "disconnected" || status === "stale" ? (
        <p role="status">{t(`board.${status}`)}</p>
      ) : null}
      <div className="dashboard-links">
        <button
          className="dashboard-link"
          type="button"
          onClick={() => openPage("Board")}
        >
          <span>
            <Columns3 />
            {t("overview.openTasks")}
          </span>
          <strong>{open.length}</strong>
          <span>
            {t("nav.pages.board")} <ArrowRight />
          </span>
        </button>
        <button
          className="dashboard-link"
          type="button"
          onClick={() => openPage("My work")}
        >
          <span>
            <ListChecks />
            {t("overview.assigned")}
          </span>
          <strong>{mine.length}</strong>
          <span>
            {t("nav.pages.myWork")} <ArrowRight />
          </span>
        </button>
        <button
          className="dashboard-link"
          type="button"
          onClick={() => openPage("Planning")}
        >
          <span>
            <CalendarDays />
            {t("overview.currentSprint")}
          </span>
          <strong>{sprint?.name ?? t("overview.inactive")}</strong>
          <span>
            {t("nav.pages.planning")} <ArrowRight />
          </span>
        </button>
      </div>
      <div className="box deadlines">
        <h2>{t("overview.deadlines")}</h2>
        {due.length ? (
          <ol>
            {due.map((task) => (
              <li key={task.num}>
                <small>
                  {data.code}-{task.num}
                </small>
                <span className="deadline-title">{task.title}</span>
                <time dateTime={task.date}>
                  {format.format(new Date(task.date))}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="no-deadlines">{t("overview.noDue")}</p>
        )}
      </div>
    </>
  );
}
