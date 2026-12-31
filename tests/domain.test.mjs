import assert from "node:assert/strict";
import test from "node:test";
import { configOf } from "../apps/server/customize.ts";
import { registerErrors } from "../apps/server/errors.ts";
import { checkTransition } from "../apps/server/workflow.ts";
import en from "../apps/web/locales/en.ts";
import it from "../apps/web/locales/it.ts";
import { apiError } from "../packages/contracts/api.ts";
import { defaults } from "../packages/contracts/config.ts";
import { messages } from "../packages/contracts/errors.ts";
import { agentReady } from "../packages/contracts/tasks.ts";

test("workflow limits leave stored settings unchanged and errors preserve v1 text", async () => {
  const settings = defaults();
  const config = configOf({ settings, doing: 2, review: 1 });
  assert.deepEqual(settings, defaults());
  let handle;
  registerErrors({
    setErrorHandler(handler) {
      handle = handler;
    },
  });
  const tx = async () => [{ total: 2 }];
  await assert.rejects(
    checkTransition(tx, "project", config, undefined, "In progress", false),
    (err) => {
      let status;
      const result = handle(
        err,
        {},
        {
          code(value) {
            status = value;
            return this;
          },
          send(body) {
            return body;
          },
        },
      );
      assert.equal(status, 409);
      assert.deepEqual(apiError.parse(result), {
        code: "CONFLICT",
        message: "In progress is at its WIP limit (2).",
        id: "wipLimit",
        params: { name: "In progress", limit: 2 },
      });
      return true;
    },
  );
  assert.deepEqual(apiError.parse({ code: "CONFLICT", message: "legacy" }), {
    code: "CONFLICT",
    message: "legacy",
  });
});
test("both locales cover every domain error and its parameters", () => {
  for (const [id, message] of Object.entries(messages)) {
    for (const locale of [it, en]) {
      const translated = locale.errors.server[id];
      assert.ok(translated, id);
      for (const token of message.match(/{{\w+}}/g) ?? [])
        assert.ok(translated.includes(token), id);
    }
  }
});
test("claim eligibility requires the complete label, Ready status and no assignee", () => {
  const task = {
    status: "Ready",
    assignee: null,
    labels: "UX, AGENT-ready , QA",
  };
  assert.ok(agentReady(task));
  for (const change of [
    { status: "Review" },
    { assignee: "member" },
    { labels: "not-agent-ready" },
  ])
    assert.ok(!agentReady({ ...task, ...change }));
});
