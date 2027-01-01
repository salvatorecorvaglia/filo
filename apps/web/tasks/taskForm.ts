import type { Config } from "../../../packages/contracts/config.ts";
import {
  priorities,
  type Task,
  type TaskCommand,
} from "../../../packages/contracts/tasks.ts";
import { splitLabels } from "./labels.ts";
export function taskFormCommand(
  form: FormData,
  draft: Task,
  description: string,
  config: Config,
  revision: number,
  touched?: ReadonlySet<string>,
): TaskCommand | undefined {
  const values = Object.fromEntries(form);
  const extras = Object.fromEntries(
    config.fields
      .filter((f) => !f.archived)
      .map((f) => [
        f.id,
        f.kind === "Multi-select"
          ? form.getAll(f.id).map(String)
          : String(form.get(f.id) ?? ""),
      ]),
  );
  const fields = {
    title: String(values.title),
    description: String(values.description),
    status: String(values.status),
    labels: String(values.labels),
    priority: priorities.find((p) => p === values.priority) ?? draft.priority,
    extras,
    points: values.points ? Number(values.points) : null,
    assignee: values.assignee ? String(values.assignee) : null,
    due: values.due ? String(values.due) : null,
    archived: draft.archived,
  };

  if (!draft.num) return { type: "create", fields };
  for (const [id, value] of Object.entries(extras)) {
    const previous = draft.extras[id] ?? (Array.isArray(value) ? [] : "");
    if (
      (touched && !touched.has(id)) ||
      JSON.stringify(previous) === JSON.stringify(value)
    )
      delete extras[id];
  }
  const original = {
    ...draft,
    description,
    points: draft.points ?? null,
    labels: splitLabels(draft.labels).join(","),
  };
  const patch = Object.fromEntries(
    Object.entries(fields).filter(([key, value]) =>
      key === "extras"
        ? Object.keys(extras).length > 0
        : (!touched || touched.has(key)) &&
          original[key as keyof typeof original] !== value,
    ),
  );

  if (!Object.keys(patch).length) return;
  return {
    type: "edit",
    fields: patch,
    revision,
    num: draft.num,
    version: draft.version,
  };
}
