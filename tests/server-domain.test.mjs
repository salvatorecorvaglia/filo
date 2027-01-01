import assert from "node:assert/strict";
import test from "node:test";
import { encodePassword, verifyPassword } from "../apps/server/password.ts";
import { validateSettings } from "../apps/server/settingsValidation.ts";
import { appendRanks, nextRank, rebalance } from "../apps/server/taskOrder.ts";
import { defaults } from "../packages/contracts/config.ts";

test("lane ranks use available gaps and rebalance at boundaries", () => {
  assert.equal(nextRank(0), 1024);
  assert.equal(nextRank(5, 10), 7);
  assert.equal(nextRank(5, 6), null);
  assert.equal(nextRank(2146998976), null);
  const original = [2, 4];
  assert.deepEqual(rebalance(original, 3, 4), { order: [2, 3, 4], step: 1024 });
  assert.deepEqual(rebalance(original, 5, null).order, [2, 4, 5]);
  assert.deepEqual(original, [2, 4]);
});
test("settings validation preserves core roles, references and limits", () => {
  const config = defaults();
  config.columns[2].limit = 4;
  assert.equal(validateSettings(defaults(), config).doing.limit, 4);
  for (const [id, change] of [
    ["uniqueNames", (c) => (c.columns[0].name = "ready")],
    ["builtInRoles", (c) => c.columns.pop()],
    ["wipWorkingStages", (c) => (c.columns[0].limit = 1)],
    ["unknownTransition", (c) => c.columns[0].blocked.push("missing")],
    [
      "invalidTemplateStatus",
      (c) => c.templates.push({ name: "Sample", status: "missing" }),
    ],
  ]) {
    const draft = defaults();
    change(draft);
    assert.throws(() => validateSettings(config, draft), { id });
  }
});
test("password storage retains its salt and digest format", async () => {
  const password = "example phrase";
  const encoded = await encodePassword(password);
  assert.match(encoded, /^[a-f0-9]{32}:[a-f0-9]{64}$/);
  assert.ok(await verifyPassword(password, encoded));
  assert.equal(await verifyPassword("other phrase", encoded), false);
  assert.equal(await verifyPassword(password), false);
});

import { sessionDevice } from "../apps/server/sessionDevice.ts";

test("device hints use broad product names and ignore unknown agents", () => {
  assert.equal(sessionDevice(), null);
  assert.equal(sessionDevice("custom-device-private"), null);
  assert.equal(
    sessionDevice("Windows Chrome/120 Safari/500 Edg/120"),
    "Edge · Windows",
  );
  assert.equal(sessionDevice("iPhone FxiOS/100 Safari/500"), "Firefox · iOS");
  assert.equal(
    sessionDevice("Macintosh Version/17 Safari/600"),
    "Safari · macOS",
  );
  assert.equal(sessionDevice("Linux Android Chrome/100"), "Chrome · Android");
});

test("bulk appends reserve spaced ranks and compact before overflow", async () => {
  const queries = [];
  const replies = [
    [],
    [{ position: 2146998976 }],
    [{ num: 8 }, { num: 4 }],
    [],
  ];
  const tx = async (_strings, ...args) => {
    queries.push(args);
    return replies.shift();
  };
  assert.deepEqual(await appendRanks(tx, "id", "Ready", []), []);
  assert.deepEqual(await appendRanks(tx, "id", "Ready", [1, 2]), [1024, 2048]);
  assert.deepEqual(await appendRanks(tx, "id", "Ready", [1, 2]), [3072, 4096]);
  assert.deepEqual(queries[2].at(-1), [1, 2]);
  assert.deepEqual(queries[3][1], [8, 4]);
  assert.equal(replies.length, 0);
});

test("choice fields reject repeated trimmed options", () => {
  for (const kind of ["Select", "Multi-select"]) {
    const config = defaults();
    config.fields.push({
      id: crypto.randomUUID(),
      kind,
      name: "Channel",
      options: "Web, Mobile, Web ",
      required: false,
      archived: false,
    });
    assert.throws(() => validateSettings(defaults(), config), {
      id: "duplicateChoices",
      params: { name: "Channel" },
    });
    config.fields[0].options = "Web, Mobile";
    validateSettings(defaults(), config);
  }
});
