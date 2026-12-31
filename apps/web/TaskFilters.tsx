import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import {
  priorities,
  type Snapshot,
  type Task,
} from "../../packages/contracts/tasks.ts";
import { priorityLabel, stageLabel } from "./labels.ts";

const schema = z.object({
  person: z.string(),
  priority: z.string(),
  status: z.string(),
  label: z.string(),
});
const view = schema.extend({
  name: z.string(),
  query: z.string(),
  sprint: z.string(),
  archive: z.boolean(),
  layout: z.string(),
});
export type View = z.infer<typeof view>;
export type Filters = z.infer<typeof schema>;
export const emptyFilters: Filters = {
  person: "",
  priority: "",
  status: "",
  label: "",
};
export function readFilters(key: string) {
  try {
    return schema.parse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
  } catch {
    return emptyFilters;
  }
}
export function splitLabels(value: string) {
  return [
    ...new Set(
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}
export function matches(task: Task, f: Filters) {
  return (
    (!f.person || (task.assignee ?? "-") === f.person) &&
    (!f.priority || task.priority === f.priority) &&
    (!f.status || task.status === f.status) &&
    (!f.label || splitLabels(task.labels).includes(f.label))
  );
}
type Current = Omit<View, "name">;
export function TaskFilters({
  data,
  current,
  storage,
  apply,
  backlog,
  mine,
}: {
  data: Snapshot;
  current: Current;
  storage: string;
  apply: (v: Current) => void;
  backlog: boolean;
  mine: boolean;
}) {
  const { t } = useTranslation();
  const [views, setViews] = useState<View[]>(() => {
    try {
      return view
        .array()
        .parse(JSON.parse(localStorage.getItem(storage) ?? "[]"));
    } catch {
      return [];
    }
  });
  const [error, warn] = useState("");
  const [name, setName] = useState("");
  const labels = useMemo(
    () =>
      [
        ...new Set(data.tasks.flatMap((task) => splitLabels(task.labels))),
      ].sort(),
    [data.tasks],
  );
  type FilterField = { key: keyof Filters; title: string; options: string[][] };
  const definitions: FilterField[] = [
    {
      key: "priority",
      title: t("drawer.priority"),
      options: priorities.map((p) => [p, priorityLabel(p, t)]),
    },
    {
      key: "person",
      title: t("drawer.assignee"),
      options: [
        ["-", t("drawer.unassigned")],
        ...data.people.map((p) => [p.id, p.name]),
      ],
    },
    {
      key: "status",
      title: t("drawer.status"),
      options: data.settings.columns.map((c) => [c.id, stageLabel(c, t)]),
    },
    { key: "label", title: t("ui.label"), options: labels.map((v) => [v, v]) },
  ];
  const fields = definitions.filter(
    (f) => !(mine && f.key === "person") && !(backlog && f.key === "status"),
  );
  function save(next: View[]) {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setViews(next);
      setName("");
      warn("");
    } catch {
      warn(t("ui.storage"));
    }
  }
  function load(v: View) {
    if (
      (v.sprint && !data.sprints.some((s) => String(s.id) === v.sprint)) ||
      (v.layout && !data.settings.layouts.some((l) => l.id === v.layout)) ||
      fields.some(
        (f) =>
          v[f.key] &&
          f.key !== "label" &&
          !f.options.some(([id]) => id === v[f.key]),
      )
    ) {
      warn(t("ui.missing"));
      return;
    }
    warn("");
    apply(v);
  }
  const active = fields.filter((f) => current[f.key]);
  return (
    <details className="advanced-filters">
      <summary>
        {t("ui.filters")}
        {active.map(({ key, options, title }) => (
          <span key={key}>
            {title} ·{" "}
            {options.find(([id]) => id === current[key])?.[1] ?? current[key]}
          </span>
        ))}
      </summary>
      <div className="filter-fields">
        {fields.map(({ key, title, options }) => (
          <label key={key}>
            {title}
            <select
              value={current[key]}
              onChange={(e) => apply({ ...current, [key]: e.target.value })}
            >
              <option value="">{t("ui.all")}</option>
              {current[key] && !options.some(([id]) => id === current[key]) && (
                <option value={current[key]}>
                  {key === "label" ? current[key] : t("ui.missing")}
                </option>
              )}
              {options.map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <form
        className="save-view"
        onSubmit={(e) => {
          e.preventDefault();
          const title = name.trim();
          if (!title) return;
          if (views.some((v) => v.name === title)) {
            warn(t("ui.duplicate"));
            return;
          }
          save([...views, { ...current, name: title }]);
        }}
      >
        <input
          aria-label={t("ui.viewName")}
          placeholder={t("ui.viewName")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={50}
        />
        <button type="submit" disabled={!name.trim()}>
          {t("ui.save")}
        </button>
      </form>
      {views.length > 0 && (
        <div className="saved-views">
          <b>{t("ui.saved")}</b>
          {views.map((v) => (
            <span key={v.name}>
              <button type="button" onClick={() => load(v)}>
                {v.name}
              </button>
              <button
                type="button"
                aria-label={`${t("ui.remove")} ${v.name}`}
                onClick={() => save(views.filter((other) => other !== v))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
