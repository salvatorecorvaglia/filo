import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import postgres from "postgres";

assert.match(process.env.PGDATABASE, /^release_restored_\d+$/);
const db = postgres();
const users = [];
const [project] = await db`select id from projects`;
try {
  await db.begin(async (tx) => {
    await tx`insert into tasks(project,num,title,status,position,description,priority,labels)
      select ${project.id},n,'Scale task '||n,'Ready',n,'Example description','Medium','' from generate_series(201,1000) n`;
    await tx`update projects set counter=1000 where id=${project.id}`;
    for (let i = 0; i < 12; i++) {
      const sid = randomBytes(32).toString("hex");
      const [account] =
        await tx`insert into accounts(email,name,password,role) values(${`member${i}@example.org`},${`Member ${i}`},'disabled','Member') returning id`;
      await tx`insert into memberships(account,project,role) values(${account.id},${project.id},'Member')`;
      await tx`insert into sessions(token,account) values(${createHash("sha256").update(sid).digest("hex")},${account.id})`;
      users.push(sid);
    }
  });
} finally {
  await db.end();
}
const origin = "http://localhost:3000";
const url = `${origin}/api/v1/projects/${project.id}?view=board`;
function request(sid, body) {
  return fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      cookie: `sid=${sid}`,
      origin,
      "content-type": "application/json",
      "accept-encoding": "gzip",
    },
    body: JSON.stringify(body),
  });
}
const times = [];
for (let round = 0; round < 51; round++) {
  await Promise.all(
    users.map(async (sid) => {
      const start = performance.now();
      const response = await request(sid);
      assert.equal(
        response.status,
        200,
        `Concurrent board read returned ${response.status}`,
      );
      const data = await response.json();
      assert.equal(data.tasks.length, 1000);
      times.push(performance.now() - start);
    }),
  );
}
times.sort((a, b) => a - b);
console.log(
  "612 reads, 12 users, 1000 cards, p95 including JSON parsing",
  Math.round(times[Math.ceil(times.length * 0.95) - 1]),
  "ms",
);
assert.ok(
  times[Math.ceil(times.length * 0.95) - 1] < 1500,
  "Board read p95 exceeds 1.5 seconds",
);
const results = await Promise.all(
  users.map(async (sid, i) => {
    const response = await request(sid, {
      type: "edit",
      num: 500,
      version: 1,
      fields: { title: `Winner ${i}` },
    });
    await response.text();
    return response.status;
  }),
);
assert.deepEqual(results.toSorted(), [200, ...Array(11).fill(409)]);
const board = await (await request(users[0])).json();
const task = board.tasks.find((t) => t.num === 500);
assert.equal(task.title, `Winner ${results.indexOf(200)}`);
assert.equal(task.version, 2);
console.log("Concurrent edit checks passed");
await test("BUG-03 title-only edit preserves description", () => {
  assert.equal(task.description, "Example description");
});
