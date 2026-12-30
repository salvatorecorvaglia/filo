import assert from "node:assert/strict";
import test from "node:test";
import { addItem, removeItem } from "../apps/web/configEdits.ts";
import { defaults, schema } from "../packages/contracts/config.ts";

test("Removing settings cleans references and ignores stale IDs", () => {
  const config = defaults();
  for (const tab of ["columns", "fields", "layouts", "templates"])
    addItem(config, tab);
  const column = config.columns.at(-1).id,
    field = config.fields.at(-1).id;
  const layout = config.layouts.at(-1),
    template = config.templates.at(-1);
  template.status = column;
  config.columns[0].blocked.push(column);
  layout.show.push(field);
  removeItem(config, "columns", "missing");
  assert.ok(layout.visible.includes(column));
  removeItem(config, "columns", column);
  removeItem(config, "fields", field);
  assert.ok(!layout.visible.includes(column));
  assert.ok(!config.columns[0].blocked.includes(column));
  assert.ok(!layout.show.includes(field));
  assert.equal(template.status, "Ready");
  schema.parse(config);
});
