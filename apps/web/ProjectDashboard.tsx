import { ArrowRight, CalendarDays, Columns3, ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { localeFor } from "./labels.ts";
import { useProjectSnapshot } from "./useProjectSnapshot.ts";

function localDay() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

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
  const [today, setToday] = useState(localDay);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(localDay()), 60000);
    return () => window.clearInterval(timer);
  }, []);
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
  const scope = sprint
    ? data.tasks.filter((task) => task.sprint === sprint.id && !task.archived)
    : [];
  const completed = scope.filter((task) => task.complete).length;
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
          {sprint && (
            <span className="sprint-progress">
              {scope.length ? (
                <>
                  {t("overview.progress", { completed, total: scope.length })}
                  <progress
                    aria-label={sprint.name}
                    max={scope.length}
                    value={completed}
                  />
                </>
              ) : (
                t("overview.noScope")
              )}
            </span>
          )}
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
                <time
                  dateTime={task.date}
                  className={task.date < today ? "overdue" : undefined}
                >
                  {task.date <= today && (
                    <b>
                      {t(
                        task.date < today
                          ? "overview.overdue"
                          : "overview.today",
                      )}{" "}
                      ·{" "}
                    </b>
                  )}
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
