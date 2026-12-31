import assert from "node:assert/strict";
import test from "node:test";
import { api } from "../apps/web/api.ts";
import i18n from "../apps/web/i18n.ts";

test("timed-out writes explain the unknown outcome and never automatically retry", async (t) => {
  const deadlines = [];
  t.mock.method(AbortSignal, "timeout", (ms) => {
    deadlines.push(ms);
    return AbortSignal.abort(new DOMException("Timed out", "TimeoutError"));
  });
  const fetch = t.mock.method(globalThis, "fetch", async (_, init) =>
    init.signal.throwIfAborted(),
  );
  await assert.rejects(api("projects/A", { type: "create" }), {
    message: i18n.t("errors.writeTimeout"),
  });
  await assert.rejects(api("session"), {
    message: i18n.t("errors.readTimeout"),
  });
  assert.deepEqual(deadlines, [30000, 15000]);
  assert.equal(fetch.mock.callCount(), 2);
});

test("conflicts retain their HTTP status and translated guidance", async (t) => {
  const replies = [
    Response.json(
      { code: "CONFLICT", id: "settingsChangedReload", message: "stale" },
      { status: 409 },
    ),
    Response.json(
      { message: "Ready is at its WIP limit (3)." },
      { status: 409 },
    ),
    new Response("no JSON", { status: 503 }),
    Response.json({ ok: true }),
  ];
  t.mock.method(globalThis, "fetch", async () => replies.shift());
  await assert.rejects(api("projects/A/planning", {}), {
    status: 409,
    code: "CONFLICT",
    message: i18n.t("errors.server.settingsChangedReload"),
  });
  await assert.rejects(api("projects/A", {}), {
    status: 409,
    message: i18n.t("errors.server.wipLimit", {
      name: i18n.t("enums.status.ready"),
      limit: 3,
    }),
  });
  await assert.rejects(api("session"), {
    status: 503,
    code: "INVALID_RESPONSE",
  });
  assert.deepEqual(await api("session"), { ok: true });
});
test("superseded reads preserve cancellation instead of reporting a timeout", async (t) => {
  const signal = AbortSignal.abort();
  t.mock.method(globalThis, "fetch", async (_, init) =>
    init.signal.throwIfAborted(),
  );
  await assert.rejects(api("projects/A", undefined, signal), {
    name: "AbortError",
  });
});
