import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import postgres from "postgres";

const db = postgres();
const sid = randomBytes(32).toString("hex");
const [project] = await db`select id from projects`;
await db`insert into sessions(token,account) select ${createHash("sha256").update(sid).digest("hex")},id from accounts where email='owner@example.org'`;
await db.end();
const url = `http://127.0.0.1:3000/api/v1/projects/${project.id}`;
async function measure(params) {
  const start = performance.now();
  const response = await fetch(url + params, {
    headers: { cookie: `sid=${sid}`, "accept-encoding": "gzip" },
  });
  assert.equal(response.status, 200);
  const text = await response.text();
  const ms = performance.now() - start;
  const bytes = Buffer.byteLength(text);
  // Match the compression threshold configured in apps/server/app.ts.
  assert.equal(
    response.headers.get("content-encoding"),
    bytes >= 1024 ? "gzip" : null,
  );
  return {
    data: JSON.parse(text),
    bytes,
    gzip: gzipSync(text).length,
    ms,
  };
}
const full = await measure(""),
  board = await measure("?view=board"),
  library = await measure("?library=1"),
  agents = await measure("?view=agents"),
  extensions = await measure("?view=extensions"),
  drawer = await measure("?view=board&task=2");
assert.equal(library.data.activity.length, 4000);
for (const result of [agents, extensions]) {
  assert.deepEqual(result.data.activity, []);
  assert.deepEqual(result.data.installed, library.data.installed);
  assert.deepEqual(result.data.settings, library.data.settings);
  assert.ok(result.bytes < library.bytes * 0.25);
}
assert.deepEqual(agents.data.runs, library.data.runs);
assert.deepEqual(agents.data.tokenUsage, library.data.tokenUsage);
assert.equal(agents.data.tasks.length, 200);
assert.deepEqual(extensions.data.tasks, []);
assert.ok(extensions.bytes < board.bytes * 0.25);
assert.equal(full.data.activity.length, 4000);
assert.equal(board.data.tasks.length, 200);
assert.equal(board.data.activity.length, 0);
assert.equal(board.data.tasks[0].comments, 20);
assert.equal(drawer.data.activity.length, 20);
assert.ok(drawer.data.activity.every((x) => x.num === 2));
assert.ok(board.bytes < full.bytes * 0.25);
for (const view of [board, drawer, agents]) {
  assert.ok(view.bytes < 100_000, "200-task snapshot exceeds 100 KB");
  assert.ok(view.gzip < 6000, "200-task compressed snapshot exceeds 6 KB");
}
assert.ok(extensions.bytes < 4096);
for (const [name, { ms, bytes, gzip }] of Object.entries({
  full,
  library,
  agents,
  extensions,
  board,
  drawer,
}))
  console.log(
    name,
    `${Math.round(ms)}ms`,
    `${bytes} bytes`,
    `${gzip} gzip bytes`,
  );
console.log("Recovery and payload checks passed");
