import assert from "node:assert/strict";
import { test } from "node:test";
import { startWorker } from "../apps/server/worker.ts";

test("worker coalesces notifications during a poll and drains before shutdown", async () => {
  const listeners = new Map();
  const first = Promise.withResolvers(),
    finish = Promise.withResolvers();
  let count = 0;
  const db = {
    async listen(channel, callback) {
      listeners.set(channel, callback);
      return { unlisten: async () => listeners.delete(channel) };
    },
    async begin() {
      count++;
      if (count === 1) return first.promise;
      return finish.promise;
    },
  };
  const stop = await startWorker(db);
  const wake = listeners.get("filo_queue");
  try {
    for (let i = 0; i < 30; i++) wake();
    assert.equal(count, 1);
    first.resolve();
    // A follow-up must run before the next timer tick.
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(count, 2);
    const stopped = stop();
    wake();
    finish.resolve();
    await stopped;
    assert.equal(listeners.size, 0);
    wake();
    assert.equal(count, 2);
  } finally {
    first.resolve();
    finish.resolve();
    if (listeners.size) await stop();
  }
});
test("worker releases its abort listener when queue subscription fails", async () => {
  let released = false;
  const db = {
    async listen(channel) {
      if (channel === "filo_queue") throw Error("Unavailable");
      return {
        unlisten: async () => {
          released = true;
        },
      };
    },
  };
  await assert.rejects(startWorker(db), /Unavailable/);
  assert.equal(released, true);
});
