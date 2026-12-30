import type { Config } from "../../packages/contracts/config.ts";
import { priorities, type Task } from "../../packages/contracts/tasks.ts";

export function indexLanes(
  tasks: Task[],
  columns: Config["columns"],
  groupBy?: Config["layouts"][number]["group"],
) {
  const visible = new Set(columns.map((c) => c.id));
  const lanes = new Map<string, Map<string, Task[]>>();
  const group = (t: Task) =>
    groupBy === "Priority"
      ? t.priority
      : groupBy === "Assignee"
        ? (t.assignee ?? "Unassigned")
        : "";
  for (const task of tasks) {
    if (!visible.has(task.status)) continue;
    const row = group(task);
    let stages = lanes.get(row);
    if (!stages) {
      stages = new Map();
      lanes.set(row, stages);
    }
    const column = stages.get(task.status);
    if (column) column.push(task);
    else stages.set(task.status, [task]);
  }
  const rows =
    groupBy === "Priority"
      ? priorities.filter((p) => lanes.has(p)).reverse()
      : Array.from(lanes.keys());
  return { lanes, group, rows: rows.length ? rows : [""] };
}

// Limits apply to the entire active column, regardless of board filters.
export function activeTotals(tasks: Task[]) {
  const totals = new Map<string, number>();
  for (const t of tasks)
    if (!t.archived) totals.set(t.status, (totals.get(t.status) ?? 0) + 1);
  return totals;
}
