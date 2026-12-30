import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../packages/contracts/catalog.ts";
import { allowed, defaults } from "../packages/contracts/config.ts";
import { checkPack, manifest } from "../packages/contracts/extensions.ts";
import { fields, updates } from "../packages/contracts/tasks.ts";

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

import { providerAllowed, readConfig } from "../apps/server/config.ts";

test("deployment settings restrict proxies and HTTP provider origins", () => {
  assert.deepEqual(readConfig({}).proxies, []);
  for (const env of [
    { TRUSTED_PROXIES: "0.0.0.0/0" },
    { TRUSTED_PROXIES: "true" },
    { PUBLIC_URL: "https://example.org/path" },
    { FILO_MASTER_KEY: "invalid" },
    { AGENT_TOKEN_DAYS: "-1" },
  ])
    assert.throws(() => readConfig(env));
  const cfg = readConfig({
    TRUSTED_PROXIES: "127.0.0.1,10.0.0.0/24",
    HTTP_PROVIDER_ORIGINS: "http://model:1234",
  });
  assert.equal(providerAllowed("https://example.org/v1", []), true);
  assert.equal(
    providerAllowed("http://model:1234/v1", cfg.httpProviders),
    true,
  );
  assert.equal(
    providerAllowed("http://model:1235/v1", cfg.httpProviders),
    false,
  );
  assert.equal(providerAllowed("http://model:1234/v1", []), false);
});

import { run } from "../packages/contracts/agents.ts";
import {
  apiError,
  externalCommand,
  planningCommand,
  session,
  workList,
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
  assert.equal(
    externalCommand.safeParse({
      action: "claim",
      num: overflow,
      version: 1,
      request: crypto.randomUUID(),
    }).success,
    false,
  );
});
test("session, error and external work responses require their documented fields", () => {
  assert.deepEqual(session.parse({ setup: false }), { setup: false });
  assert.ok(!session.safeParse({}).success);
  assert.ok(!apiError.safeParse({ message: "Missing code" }).success);
  assert.ok(!workList.safeParse({ tasks: [] }).success);
});
test("planning and task proposals cannot exchange output formats", () => {
  const summary = {
    id: "r",
    agent: "a",
    created: "now",
    state: "review",
    requested_by: "A",
    reviewed_by: null,
    attempts: 1,
    error: null,
    tokens: null,
  };
  const plan = {
    ...summary,
    sprint: 1,
    num: null,
    version: null,
    output: { summary: "choose", items: [{ num: 3, version: 1 }] },
  };
  assert.ok(run.safeParse(plan).success);
  assert.ok(
    !run.safeParse({ ...plan, num: 1, sprint: null, version: 1 }).success,
  );
  assert.ok(
    run.safeParse({ ...plan, num: 1, sprint: null, version: 1, output: null })
      .success,
  );
});
