import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../apps/catalog.ts";
import { allowed, defaults } from "../apps/config.ts";
import { checkPack, manifest } from "../apps/extensions.ts";
import { fields } from "../apps/tasks.ts";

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
