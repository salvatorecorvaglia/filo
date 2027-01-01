import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import postgres from "postgres";

assert.match(process.env.PGDATABASE, /^test_load_\d+$/);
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
  drawer = await measure("?view=board&task=2");
assert.equal(full.data.activity.length, 4000);
assert.equal(board.data.tasks.length, 200);
assert.equal(board.data.activity.length, 0);
assert.equal(board.data.tasks[0].comments, 20);
assert.equal(drawer.data.activity.length, 20);
assert.ok(drawer.data.activity.every((x) => x.num === 2));
assert.ok(board.bytes < full.bytes * 0.25);
for (const view of [board, drawer]) {
  assert.ok(view.bytes < 100_000, "200-task snapshot exceeds 100 KB");
  assert.ok(view.gzip < 6000, "200-task compressed snapshot exceeds 6 KB");
}
for (const [name, { ms, bytes, gzip }] of Object.entries({
  full,
  board,
  drawer,
}))
  console.log(
    name,
    `${Math.round(ms)}ms`,
    `${bytes} bytes`,
    `${gzip} gzip bytes`,
  );
console.log("Payload checks passed");

import { randomUUID } from "node:crypto";
// Exercise the actual query builder and count SQL statements without logging parameters.
import { authorization } from "../apps/server/access.ts";
import { validateValues } from "../apps/server/customize.ts";
import { snapshot } from "../apps/server/snapshot.ts";
import { mutateTask } from "../apps/server/tasks.ts";
import { defaults } from "../packages/contracts/config.ts";

const statements = [];
const probe = postgres({ debug: (_, sql) => statements.push(sql) });
try {
  const access = await authorization(probe).access(
    { id: project.id },
    sid,
    true,
  );
  statements.length = 0;
  const start = performance.now();
  const page = await snapshot(probe, access, { view: "board", compact: "1" });
  const reads = statements.filter((s) => /^select/i.test(s.trim())).length;
  console.log(
    "Compact snapshot",
    reads,
    "SELECTs",
    Math.round(performance.now() - start),
    "ms",
    Buffer.byteLength(JSON.stringify(page)),
    "bytes",
  );
  assert.equal(reads, 5); // Includes transaction-local session verification.
  assert.equal(page.tasks[0].comments, 20);
  const config = defaults(),
    values = {};
  for (let i = 0; i < 60; i++) {
    const id = randomUUID();
    config.fields.push({
      id,
      name: `Person ${i}`,
      kind: "Member",
      required: false,
      archived: false,
      options: "",
    });
    values[id] = access.user.id;
  }
  statements.length = 0;
  await validateValues(probe, project.id, config, values);
  assert.equal(statements.length, 1);
  statements.length = 0;
  await validateValues(probe, project.id, config, {}, values);
  assert.equal(statements.length, 0);
  const [sprint] =
    await probe`insert into sprints(project,name,goal,starts,ends,capacity,state) values(${project.id},'Test','History',current_date,current_date,100,'active') returning id`;
  await probe`insert into burn(sprint,remaining) select ${sprint.id},n from generate_series(1,1000)n`;
  const first = await measure("?history=paged");
  assert.equal(first.data.burn.length, 0);
  assert.equal(first.data.activity.length, 50);
  assert.equal(first.data.nextActivity, first.data.activity.at(-1).id);
  const next = await measure(
    `/activity?beforeActivity=${first.data.nextActivity}`,
  );
  assert.equal(next.data.tasks, undefined);
  assert.equal(next.data.activity.length, 50);
  assert.ok(
    next.data.activity.every((row) => row.id < first.data.nextActivity),
  );
  const one = await measure("/activity?task=1");
  assert.equal(one.data.activity.length, 20);
  assert.ok(one.data.activity.every((row) => row.num === 1));
  await probe.begin(async (holder) => {
    await holder`select id from projects where id=${project.id} for update`;
    await assert.rejects(
      probe.begin(async (waiter) => {
        await waiter`set local lock_timeout='75ms'`;
        const start = performance.now();
        try {
          await waiter`select id from projects where id=${project.id} for update`;
        } finally {
          console.log(
            "Contended project lock ms",
            Math.round(performance.now() - start),
          );
        }
      }),
      { code: "55P03" },
    );
  });
  const planning = await measure("?view=planning&compact=1");
  const lazy = await measure("?view=planning&compact=1&history=lazy");
  assert.equal(planning.data.burn.length, 1000);
  assert.equal(lazy.data.burn.length, 0);
  assert.ok(lazy.bytes < planning.bytes);
  console.log("Planning bytes, full vs lazy", planning.bytes, lazy.bytes);
  const history = async (before = "") => {
    const r = await fetch(`${url}/burn?sprint=${sprint.id}${before}`, {
      headers: { cookie: `sid=${sid}` },
    });
    assert.equal(r.status, 200);
    return r.json();
  };
  const latest = await history();
  assert.equal(latest.entries.length, 100);
  assert.equal(latest.entries.at(-1).id, lazy.data.sprints[0].latestBurn);
  const older = await history(`&before=${latest.before}`);
  assert.equal(older.entries.at(-1).id, latest.entries[0].id - 1);
  await probe`update tasks set sprint=${sprint.id},points=1 where project=${project.id} and num=1`;
  statements.length = 0;
  await mutateTask(probe, access, {
    type: "comment",
    num: 1,
    text: "New comment",
  });
  assert.ok(!statements.some((sql) => sql.includes("insert into burn")));
  assert.equal(
    (await snapshot(probe, access, { view: "board", compact: "1" })).tasks[0]
      .comments,
    21,
  );
} finally {
  await probe.end();
}
