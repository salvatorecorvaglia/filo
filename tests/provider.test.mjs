import assert from "node:assert/strict";
import test from "node:test";
import { chat, retryable } from "../apps/server/provider.ts";

const provider = {
  endpoint: "https://model.invalid/",
  timeout: 5,
  model: "test",
};
test("model calls disallow redirects and reject invalid token accounting", async (t) => {
  const ctrl = new AbortController();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://model.invalid/chat/completions");
    assert.equal(options.redirect, "error");
    ctrl.abort();
    assert.equal(options.signal.aborted, true);
    return Response.json({
      choices: [{ message: { content: "summary" } }],
      usage: { total_tokens: -1 },
    });
  });
  assert.deepEqual(await chat(provider, "system", {}, ctrl.signal), {
    value: "summary",
    tokens: null,
  });
});
test("oversized provider responses cancel the stream without retry", async (t) => {
  let cancelled = false;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(512000));
            controller.enqueue(new Uint8Array(1));
          },
          cancel() {
            cancelled = true;
          },
        }),
      ),
  );
  await assert.rejects(
    chat(provider, "system", {}),
    (error) => error.message === "Oversize response" && !retryable(error),
  );
  assert.ok(cancelled);
});
