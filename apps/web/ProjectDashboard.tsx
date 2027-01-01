import { ArrowRight, CalendarDays, Columns3, ListChecks } from "lucide-react";
import { useTranslation } from "react-i18next";
import { byDeadline } from "./groupAgenda.ts";
import { localeFor } from "./labels.ts";
import { useTaskWorkspace } from "./useTaskWorkspace.tsx";
import { useToday } from "./useToday.ts";

export function ProjectDashboard({
  project,
  role,
  user,
  openPage,
}: {
  project: string;
  role: string;
  user: string;
  openPage: (page: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const today = useToday();
  const { data, syncAlert, alert, drawer, setDraft } = useTaskWorkspace(
    `projects/${project}`,
    "Board",
    role,
    user,
  );
  if (!data) return syncAlert || <p role="status">{t("auth.opening")}</p>;
  const open = data.tasks.filter((task) => !task.complete && !task.archived);
  const mine = open.filter((task) => task.assignee === user);
  const due = mine
    .sort(byDeadline)
    .flatMap((task) =>
      task.due
        ? [{ num: task.num, title: task.title, date: task.due, source: task }]
        : [],
    )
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
      {drawer || (
        <>
          {syncAlert}
          {alert}
        </>
      )}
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
                <button
                  type="button"
                  className="deadline-title"
                  onClick={() => setDraft(task.source)}
                >
                  {task.title}
                </button>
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
