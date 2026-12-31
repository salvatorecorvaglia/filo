import { z } from "zod";
import type { Snapshot, Task } from "../../../packages/contracts/tasks.ts";
import { tabStore } from "../storage.ts";
import { splitLabels } from "../tasks/labels.ts";

const schema = z.object({
  person: z.string(),
  priority: z.string(),
  status: z.string(),
  label: z.string(),
});
export const view = schema.extend({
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
    return schema.parse(JSON.parse(tabStore.getItem(key) ?? "null"));
  } catch {
    return emptyFilters;
  }
}
export function matches(task: Task, f: Filters) {
  return (
    (!f.person || (task.assignee ?? "-") === f.person) &&
    (!f.priority || task.priority === f.priority) &&
    (!f.status || task.status === f.status) &&
    (!f.label || splitLabels(task.labels).includes(f.label))
  );
}
export function selectTasks(
  data: Snapshot | undefined,
  {
    query,
    scope,
    backlog,
    archive,
    layout,
    mine,
    user,
    extra,
  }: {
    query: string;
    scope: string;
    backlog: boolean;
    archive: boolean;
    layout?: Snapshot["settings"]["layouts"][number];
    mine: boolean;
    user: string;
    extra: Filters;
  },
) {
  if (!data) return [];
  const needle = query.toLowerCase();
  return data.tasks.filter(
    (t) =>
      (!backlog || t.status === "Backlog") &&
      (!scope || t.sprint === Number(scope)) &&
      t.archived === archive &&
      matches(t, extra) &&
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
}
