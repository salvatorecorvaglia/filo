import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../apps/server/app.ts";
import { version } from "../apps/server/migrations.ts";

test("the app factory registers v1 and health routes without binding a port", async () => {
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
    for (const [headers, expected] of [
      [{ origin: "https://other.invalid" }, 403],
      [
        {
          origin: "http://localhost:3000",
          "content-type": "text/plain",
        },
        403,
      ],
      [
        {
          origin: "http://localhost:3000",
          "content-type": "application/jsonx",
        },
        403,
      ],
    ]) {
      const post = await app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        headers,
        payload: "{}",
      });
      assert.equal(post.statusCode, expected, JSON.stringify(headers));
    }
  } finally {
    await app.close();
  }
  assert.equal(subscriptions.size, 0);
});
