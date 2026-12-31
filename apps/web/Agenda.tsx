import "./agenda.css";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Config } from "../../packages/contracts/config.ts";
import type { Task } from "../../packages/contracts/tasks.ts";
import { groupAgenda } from "./groupAgenda.ts";
import { localeFor, priorityLabel, stageLabel } from "./labels.ts";
import { useToday } from "./useToday.ts";

export function Agenda({
  tasks,
  columns,
  code,
  open,
}: {
  tasks: Task[];
  columns: Config["columns"];
  code: string;
  open: (task: Task) => void;
}) {
  const { t, i18n } = useTranslation();
  const today = useToday();
  const groups = useMemo(() => groupAgenda(tasks, today), [tasks, today]);
  const stages = new Map(columns.map((c) => [c.id, stageLabel(c, t)]));
  const format = new Intl.DateTimeFormat(
    localeFor(i18n.resolvedLanguage ?? "it"),
    { dateStyle: "medium", timeZone: "UTC" },
  );
  return (
    <div className="agenda">
      {Object.entries(groups).map(
        ([key, items]) =>
          items.length > 0 && (
            <div className="agenda-group" key={key} data-group={key}>
              <h2>
                {t(`agenda.${key}`)} <small>{items.length}</small>
              </h2>
              {items.map((task) => (
                <button
                  className="agenda-item"
                  type="button"
                  key={task.num}
                  onClick={() => open(task)}
                >
                  <span>
                    {code}-{task.num}
                  </span>
                  <b>{task.title}</b>
                  <span>{stages.get(task.status) ?? task.status}</span>
                  <span data-priority={task.priority}>
                    {priorityLabel(task.priority, t)}
                  </span>
                  {task.due && (
                    <time dateTime={task.due}>
                      {format.format(new Date(task.due))}
                    </time>
                  )}
                </button>
              ))}
            </div>
          ),
      )}
    </div>
  );
}
