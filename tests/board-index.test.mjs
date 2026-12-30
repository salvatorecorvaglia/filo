import assert from "node:assert/strict";
import test from "node:test";
import { activeTotals, indexLanes } from "../apps/web/boardIndex.ts";

const columns = [{ id: "Ready" }, { id: "Review" }];
const tasks = [
  { num: 4, status: "Ready", priority: "Low", assignee: null },
  { num: 2, status: "Ready", priority: "Urgent", assignee: "a" },
  { num: 1, status: "Ready", priority: "Low", assignee: null },
  { num: 3, status: "Review", priority: "Medium", assignee: "a" },
  { num: 5, status: "Hidden", priority: "High", assignee: "b" },
];
test("Swimlanes preserve snapshot order and omit hidden groups", () => {
  const byOwner = indexLanes(tasks, columns, "Assignee");
  assert.deepEqual(byOwner.rows, ["Unassigned", "a"]);
  assert.deepEqual(
    byOwner.lanes
      .get("Unassigned")
      .get("Ready")
      .map((t) => t.num),
    [4, 1],
  );
  assert.deepEqual(byOwner.lanes.get("a").get("Review"), [tasks[3]]);
  assert.deepEqual(indexLanes(tasks, columns, "Priority").rows, [
    "Urgent",
    "Medium",
    "Low",
  ]);
  assert.deepEqual(indexLanes([], columns, "Priority").rows, [""]);
  assert.deepEqual(
    indexLanes(tasks, columns).lanes.get("").get("Ready"),
    tasks.slice(0, 3),
  );
});
test("Column limits include filtered active tasks and exclude archives", () => {
  const totals = activeTotals([...tasks, { status: "Ready", archived: true }]);
  assert.equal(totals.get("Ready"), 3);
  assert.equal(totals.get("Review"), 1);
});
test("Large grouped board visits each task a bounded number of times", () => {
  let reads = 0;
  const large = Array.from({ length: 5000 }, (_, i) => ({
    assignee: String(i % 100),
    get status() {
      reads++;
      return i % 2 ? "Ready" : "Review";
    },
  }));
  const { rows, lanes } = indexLanes(large, columns, "Assignee");
  assert.equal(rows.length, 100);
  assert.equal(lanes.get("1").get("Ready").length, 50);
  assert.ok(reads <= large.length * 3);
});
