import assert from "node:assert/strict";
import test from "node:test";
import { receipt } from "../apps/server/receipts.ts";
import { acknowledged, taskChanged } from "../packages/contracts/api.ts";
import {
  compactSnapshot,
  detailSnapshot,
} from "../packages/contracts/tasks.ts";
import { fixture } from "./fixture.mjs";

test("receipts bind the actor, project, operation and normalized command", async () => {
  const rows = new Map();
  function tx([sql], project, actor, key, fingerprint, response) {
    const index = [project, actor, key].join("/");
    if (sql.startsWith("select"))
      return rows.has(index) ? [rows.get(index)] : [];
    assert.match(sql, /insert into mutation_receipts/);
    rows.set(index, { fingerprint, response });
  }
  tx.json = (value) => value;
  const key = crypto.randomUUID();
  const command = { type: "comment", num: 7, text: "Hello" };
  const load = (project, actor) =>
    receipt(tx, project, actor, key, command, taskChanged);
  assert.equal(
    await receipt(tx, "p", "a", undefined, command, taskChanged),
    undefined,
  );
  await assert.rejects(receipt(tx, "p", "a", "bad", command, taskChanged));
  const initial = await load("p", "a");
  assert.equal(initial.result, undefined);
  await initial.save({ num: 7 });
  assert.deepEqual((await load("p", "a")).result, { num: 7 });
  assert.equal((await load("q", "a")).result, undefined);
  assert.equal((await load("p", "b")).result, undefined);
  await assert.rejects(
    receipt(tx, "p", "a", key, { type: "plan" }, acknowledged),
    { statusCode: 409, id: "operationConflict" },
  );
});

test("snapshot contracts preserve roles, allow legacy omissions and reject invalid roles", () => {
  const { data } = fixture();
  for (const schema of [compactSnapshot, detailSnapshot]) {
    assert.equal(schema.parse(data).projectRole, undefined);
    assert.equal(
      schema.parse({ ...data, projectRole: "Viewer" }).projectRole,
      "Viewer",
    );
    assert.equal(
      schema.safeParse({ ...data, projectRole: "Admin" }).success,
      false,
    );
  }
  assert.equal(taskChanged.safeParse({ ok: true }).success, false);
  assert.equal(acknowledged.safeParse({ ok: false }).success, false);
});

import { beginOperation } from "../apps/web/sync/operations.ts";

test("retry keys survive uncertain outcomes and are scoped by account, project and payload", async () => {
  const payload = { type: "create", fields: { title: "Example" } };
  const begin = () => beginOperation("user", "projects/A", payload);
  const first = await begin();
  assert.equal((await begin()).key, first.key);
  for (const other of [
    await beginOperation("user", "projects/B", payload),
    await beginOperation("other", "projects/A", payload),
    await beginOperation("user", "projects/A", {
      ...payload,
      fields: { title: "Changed" },
    }),
  ]) {
    assert.notEqual(other.key, first.key);
    other.finish();
  }
  first.finish();
  const fresh = await begin();
  assert.notEqual(fresh.key, first.key);
  first.finish();
  assert.equal((await begin()).key, fresh.key);
  fresh.finish();
});
