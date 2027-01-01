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
  assert.deepEqual(slow.messages, ["ready"]);
  assert.deepEqual(fast.messages, ["ready", "refresh", "refresh"]);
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

test("access notification rechecks only affected sockets and cleans up", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let validate, attach, notify;
  const origin = "https://filo.test";
  const app = {
    register: async () => {},
    addHook() {},
    get(_, opts, handler) {
      validate = opts.preValidation;
      attach = handler;
    },
  };
  const db = {
    async listen(_, callback) {
      notify = callback;
      return { unlisten: async () => {} };
    },
  };
  let revoked = false;
  const checked = [];
  await registerRealtime(
    app,
    db,
    {
      async access(_, sid) {
        checked.push(sid);
        if (revoked && sid === "expired") throw Error("revoked");
        return { user: { id: sid === "other" ? "b" : "a" } };
      },
    },
    origin,
    "/projects/:id",
  );
  const closed = [];
  for (const sid of ["expired", "valid", "other"]) {
    const req = {
      params: { id: "project" },
      headers: { origin },
      cookies: { sid },
      log: { debug() {} },
    };
    await validate(req);
    const socket = Object.assign(new EventEmitter(), {
      readyState: 1,
      send() {},
      close(code) {
        closed.push([sid, code]);
        this.emit("close", code);
      },
    });
    attach(socket, req);
  }
  checked.length = 0;
  revoked = true;
  notify("access:a");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(checked, ["expired", "valid"]);
  assert.deepEqual(closed, [["expired", 4001]]);
  checked.length = 0;
  notify("access:a");
  assert.deepEqual(checked, ["valid"]);
});
