import assert from "node:assert/strict";
import test from "node:test";
import { allowed, defaults } from "../packages/contracts/config.ts";
import { fields, updates } from "../packages/contracts/tasks.ts";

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

import { readConfig } from "../apps/server/config.ts";

test("deployment settings restrict proxies and origins", () => {
  assert.deepEqual(readConfig({}).proxies, []);
  for (const env of [
    { TRUSTED_PROXIES: "0.0.0.0/0" },
    { TRUSTED_PROXIES: "true" },
    { PUBLIC_URL: "https://example.org/path" },
  ])
    assert.throws(() => readConfig(env));
  const cfg = readConfig({
    TRUSTED_PROXIES: "127.0.0.1,10.0.0.0/24",
  });
  assert.deepEqual(cfg.proxies, ["127.0.0.1", "10.0.0.0/24"]);
  assert.equal(cfg.origin, "http://localhost:3000");
});

import {
  apiError,
  planningCommand,
  session,
} from "../packages/contracts/api.ts";
import { taskCommand } from "../packages/contracts/tasks.ts";

test("v1 contracts reject out of range task and sprint identifiers", () => {
  const overflow = 2147483648;
  assert.equal(
    taskCommand.safeParse({ type: "comment", num: overflow, text: "x" })
      .success,
    false,
  );
  assert.equal(
    planningCommand.safeParse({ type: "start", sprint: overflow }).success,
    false,
  );
});
test("session and error responses require their documented fields", () => {
  assert.deepEqual(session.parse({ setup: false }), { setup: false });
  assert.ok(!session.safeParse({}).success);
  assert.ok(!apiError.safeParse({ message: "Missing code" }).success);
});
test("task and sprint dates reject year zero", () => {
  assert.ok(!fields.safeParse({ title: "bad", due: "0000-01-01" }).success);
  assert.ok(
    !planningCommand.safeParse({
      type: "plan",
      name: "Sprint",
      goal: "Test",
      capacity: 1,
      starts: "0000-01-01",
      ends: "2027-01-01",
    }).success,
  );
  assert.ok(fields.safeParse({ title: "valid", due: "2028-02-29" }).success);
});

test("pool and query limits reject unsafe configuration", () => {
  for (const env of [
    { DB_POOL_MAX: "0" },
    { DB_LOCK_TIMEOUT_MS: "12000" },
    { DB_STATEMENT_TIMEOUT_MS: "3s" },
  ])
    assert.throws(() => readConfig(env));
  assert.equal(readConfig({ DB_POOL_MAX: "4" }).database.max, 4);
});
