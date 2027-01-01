import type {
  detailSnapshot,
  Snapshot,
} from "../../../packages/contracts/tasks.ts";
export function snapshotParams(
  view: "board" | "planning",
  task: number,
  requestedOptions: { archives: boolean; descriptions: boolean },
  activity?: number,
) {
  const params = new URLSearchParams({ view, compact: "1" });
  if (view === "planning") params.set("history", "lazy");
  if (task) params.set("detail", "1");
  else {
    if (requestedOptions.archives) params.set("archives", "1");
    if (requestedOptions.descriptions) params.set("descriptions", "1");
  }

  if (activity && task) params.set("beforeActivity", String(activity));
  if (task) params.set("task", String(task));
  return params;
}
export function mergeDetail(
  current: Snapshot | undefined,
  detail: ReturnType<typeof detailSnapshot.parse>,
): Snapshot | undefined {
  if (!current) return current;
  const incoming = new Map(detail.tasks.map((t) => [t.num, t]));
  const tasks = current.tasks.map((t) => {
    const fresh = incoming.get(t.num);
    incoming.delete(t.num);
    return fresh ? { ...t, ...fresh } : t;
  });
  return {
    ...current,
    activity: detail.activity,
    tasks: tasks.concat([...incoming.values()]),
    nextActivity: detail.nextActivity,
  };
}

// Parsed snapshots are JSON data. Revisions alone can miss changes to comments or people.
export function reuseSnapshot(
  current: Snapshot | undefined,
  incoming: Snapshot,
) {
  return current && JSON.stringify(current) === JSON.stringify(incoming)
    ? current
    : incoming;
}
