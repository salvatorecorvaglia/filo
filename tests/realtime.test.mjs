import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { registerRealtime } from "../apps/server/realtime.ts";

test("backpressure closes only the slow subscriber and releases its heartbeat", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let attach, notify, shutdown;
  const db = {
    listen: async (_, send) => {
      notify = send;
      return { unlisten: async () => {} };
    },
  };
  const app = {
    register: async () => {},
    get: (_, _options, handler) => {
      attach = handler;
    },
    addHook: (_, close) => {
      shutdown = close;
    },
  };
  let checks = 0;
  await registerRealtime(
    app,
    db,
    {
      access: async () => {
        checks++;
      },
    },
    "http://localhost",
    "/projects/:id",
  );
  function client() {
    const messages = [];
    const socket = Object.assign(new EventEmitter(), {
      readyState: 1,
      bufferedAmount: 0,
      send: (msg) => messages.push(msg),
      ping: () => {},
      terminate() {
        this.readyState = 3;
        this.emit("close", 1006);
      },
    });
    attach(socket, {
      params: { id: "project" },
      cookies: {},
      log: { debug() {}, warn() {} },
    });
    return { socket, messages };
  }
  const slow = client(),
    fast = client();
  slow.socket.bufferedAmount = 65536;
  notify("project");
  slow.socket.bufferedAmount = 0;
  notify("project");
  assert.deepEqual(slow.messages, ["refresh"]);
  assert.deepEqual(fast.messages, ["refresh", "refresh", "refresh"]);
  t.mock.timers.tick(30000);
  assert.equal(checks, 1);
  // The first access promise has not resumed. A second tick must not
  // terminate the connection before its ping has even been sent.
  t.mock.timers.tick(30000);
  assert.equal(fast.socket.readyState, 1);
  assert.equal(checks, 1);
  fast.socket.terminate();
  notify("project");
  t.mock.timers.tick(60000);
  assert.equal(checks, 1);
  assert.equal(fast.messages.length, 3);
  await shutdown();
});
