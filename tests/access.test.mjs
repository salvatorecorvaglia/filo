import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { authorization } from "../apps/server/access.ts";

test("session reads share one request only and writes revalidate the session", async () => {
  let reads = 0;
  const { current } = authorization(async () =>
    ++reads === 1 ? [{ id: "user" }] : [],
  );
  const request = { method: "GET", cookies: { sid: "sample" } };
  const [one, two] = await Promise.all([current(request), current(request)]);
  assert.equal(one.id, "user");
  assert.equal(two, one);
  assert.equal(reads, 1);
  assert.equal(await current({ ...request }), undefined);
  const write = { ...request, method: "POST" };
  await current(write);
  await current(write);
  assert.equal(reads, 4);
});
test("membership changes apply to the next project authorization", async () => {
  const params = { id: randomUUID() };
  let membership = "Lead";
  const { access } = authorization(async ([query]) =>
    query.includes("memberships")
      ? membership
        ? [{ role: membership }]
        : []
      : [{ role: "Member", id: "u" }],
  );
  assert.equal((await access(params, "sid", true)).lead, true);
  membership = "Viewer";
  assert.equal((await access(params, "sid")).lead, false);
  await assert.rejects(access(params, "sid", true), { statusCode: 403 });
  membership = null;
  await assert.rejects(access(params, "sid"), { statusCode: 403 });
});
