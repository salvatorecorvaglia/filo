import type { Task } from "../../../packages/contracts/tasks.ts";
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
export function availableLabels(tasks: Task[]) {
  return [...new Set(tasks.flatMap((task) => splitLabels(task.labels)))].sort();
}
