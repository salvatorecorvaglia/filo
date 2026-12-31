import { priorities, type Task } from "../../packages/contracts/tasks.ts";

export function byDeadline(a: Task, b: Task) {
  if (a.due !== b.due) {
    if (!a.due) return 1;
    if (!b.due) return -1;
    return a.due < b.due ? -1 : 1;
  }
  return (
    priorities.indexOf(b.priority) - priorities.indexOf(a.priority) ||
    a.num - b.num
  );
}

export function groupAgenda(tasks: Task[], today: string) {
  const end = new Date(today);
  end.setUTCDate(end.getUTCDate() + 7);
  const week = end.toISOString().slice(0, 10);
  const groups: Record<
    | "overdue"
    | "today"
    | "week"
    | "later"
    | "undated"
    | "completed"
    | "archived",
    Task[]
  > = {
    overdue: [],
    today: [],
    week: [],
    later: [],
    undated: [],
    completed: [],
    archived: [],
  };
  for (const task of tasks.toSorted(byDeadline)) {
    if (task.archived) groups.archived.push(task);
    else if (task.complete) groups.completed.push(task);
    else if (!task.due) groups.undated.push(task);
    else if (task.due < today) groups.overdue.push(task);
    else if (task.due === today) groups.today.push(task);
    else if (task.due <= week) groups.week.push(task);
    else groups.later.push(task);
  }
  return groups;
}
