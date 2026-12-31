import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../apps/server/app.ts";
import { version } from "../apps/server/migrations.ts";
import { apiError } from "../packages/contracts/api.ts";

test("the app factory registers v1 and health routes without starting a worker or binding a port", async () => {
  const subscriptions = new Set();
  let history = Array.from({ length: version }, (_, i) => ({ version: i + 1 }));
  const db = async ([sql]) => {
    if (sql.includes("from organization")) return [{ id: 1 }];
    if (sql.includes("from migrations")) return history;
    if (sql.startsWith("select 1")) return [];
    throw Error("Unexpected query");
  };
  db.listen = async (channel) => {
    subscriptions.add(channel);
    return { unlisten: async () => subscriptions.delete(channel) };
  };
  const app = await buildApp(db);
  try {
    assert.equal(app.server.listening, false);
    assert.deepEqual([...subscriptions], ["filo_board"]);
    for (const url of ["/live", "/health", "/ready"]) {
      const res = await app.inject({ url });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(
        res.json(),
        url === "/ready" ? { ok: true, version } : { ok: true },
      );
    }
    const valid = history;
    for (history of [
      [],
      valid.slice(1),
      valid.slice(0, -1),
      [...valid, { version: version + 1 }],
    ]) {
      const response = await app.inject({ url: "/ready" });
      assert.equal(response.statusCode, 503);
      assert.deepEqual(response.json(), { ok: false });
    }
    const doc = (
      await app.inject({ url: "/api/v1/agent/openapi.json" })
    ).json();
    const work = doc.paths["/api/v1/agent/work"];
    assert.equal(
      work.get.responses[200].content["application/json"].schema.properties
        .tasks.type,
      "array",
    );
    assert.ok(work.post.responses[200].content["application/json"].schema);
    for (const [type, expected] of [
      ["application/json; charset=utf-8", 401],
      ["text/plain", 403],
      ["application/jsonx", 403],
    ]) {
      const post = await app.inject({
        method: "POST",
        url: "/api/v1/agent/work",
        headers: { "content-type": type },
        payload: "{}",
      });
      assert.equal(post.statusCode, expected, type);
    }
    const rejected = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin: "https://other.invalid" },
      payload: {},
    });
    assert.equal(rejected.statusCode, 403);
    const res = await app.inject({ url: "/api/v1/agent/work" });
    assert.equal(res.statusCode, 401);
    assert.equal(apiError.parse(res.json()).code, "UNAUTHENTICATED");
  } finally {
    await app.close();
  }
  assert.equal(subscriptions.size, 0);
});
