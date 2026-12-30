import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../apps/catalog.ts";
import { allowed, defaults } from "../apps/config.ts";
import { checkPack, manifest } from "../apps/extensions.ts";
import { fields, updates } from "../apps/tasks.ts";

test("catalog manifests survive JSON serialization", () => {
  for (const pack of catalog)
    assert.deepEqual(
      checkPack(manifest.parse(JSON.parse(JSON.stringify(pack)))),
      [],
    );
});
test("workflow restrictions are directional", () => {
  const config = defaults();
  config.columns[0].blocked = ["Ready"];
  assert.equal(allowed(config, "Backlog", "Ready"), false);
  assert.equal(allowed(config, "Ready", "Backlog"), true);
});
test("creation defaults", () => {
  const task = fields.parse({ title: " Example " });
  assert.equal(task.title, "Example");
  assert.equal(task.status, "Ready");
  assert.equal(task.archived, false);
});

test("edits preserve omission and explicit clearing", () => {
  assert.deepEqual(updates.parse({ title: " Renamed " }), { title: "Renamed" });
  const cleared = {
    description: "",
    points: null,
    assignee: null,
    due: null,
    labels: "",
    archived: false,
  };
  assert.deepEqual(updates.parse(cleared), cleared);
  assert.equal(updates.safeParse({}).success, false);
});
