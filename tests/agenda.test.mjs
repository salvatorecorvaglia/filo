import assert from "node:assert/strict";
import test from "node:test";
import { groupAgenda } from "../apps/web/groupAgenda.ts";

test("agenda groups calendar days across years without moving completed or archived tasks into overdue", () => {
  const tasks = [
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-07",
    "2027-01-08",
    null,
    "2026-12-29",
    "2026-12-28",
  ].map((due, num) => ({
    due,
    num,
    priority: "Low",
    complete: num >= 6,
    archived: num === 7,
  }));
  const groups = groupAgenda(tasks, "2026-12-31");
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(groups).map(([key, items]) => [
        key,
        items.map((task) => task.num),
      ]),
    ),
    {
      overdue: [0],
      today: [1],
      week: [2, 3],
      later: [4],
      undated: [5],
      completed: [6],
      archived: [7],
    },
  );
});
test("agenda sorts by date, priority and task number without mutating the board", () => {
  const tasks = ["Low", "Urgent", "High", "Urgent", "Medium"].map(
    (priority, num) => ({
      num,
      priority,
      due: num === 0 ? "2028-02-29" : "2028-03-01",
    }),
  );
  assert.deepEqual(
    groupAgenda(tasks, "2028-02-28").week.map((task) => task.num),
    [0, 1, 3, 2, 4],
  );
  assert.deepEqual(
    tasks.map((task) => task.num),
    [0, 1, 2, 3, 4],
  );
});
