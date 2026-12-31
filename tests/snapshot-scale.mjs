import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import postgres from "postgres";

assert.match(process.env.PGDATABASE, /^release_restored_\d+$/);
const db = postgres();
const sid = randomBytes(32).toString("hex");
try {
  const [project] =
    await db`insert into projects(name,code,counter) values('Snapshot benchmark','PERF',10000) returning id`;
  await db`insert into sessions(token,account) select ${createHash("sha256").update(sid).digest("hex")},id from accounts where email='owner@example.org'`;
  const url = `http://127.0.0.1:3000/api/v1/projects/${project.id}?view=board`;
  async function measure(query) {
    const samples = [];
    let bytes, gzip, data;
    for (let i = 0; i < 4; i++) {
      const start = performance.now();
      const response = await fetch(url + query, {
        headers: { cookie: `sid=${sid}`, "accept-encoding": "gzip" },
      });
      assert.equal(response.status, 200);
      const text = await response.text();
      data = JSON.parse(text);
      if (i) samples.push(performance.now() - start);
      else {
        bytes = Buffer.byteLength(text);
        gzip = gzipSync(text).length;
      }
    }
    return {
      data,
      bytes,
      gzip,
      ms: Math.round(samples.sort((a, b) => a - b)[1]),
    };
  }
  let previous = 0;
  for (const size of [1000, 5000, 10000]) {
    await db`insert into tasks(project,num,title,status,position,description,priority,labels,archived)
 select ${project.id},n,'Review release checklist '||n,'Ready',n,
 repeat('Verify rollout for ticket '||n||' and review acceptance criteria with the owner. '||md5(n::text)||' ',6),
 'Medium','release,QA',n%5=0 from generate_series(${previous + 1}::int,${size}::int) n`;
    previous = size;
    await db`insert into activity(project,num,actor,kind,body) select ${project.id},1,id,'comment','Review '||n from accounts cross join generate_series(1,100) n where email='owner@example.org'`;
    const legacy = await measure("");
    const compact = await measure("&compact=1");
    const detail = await measure("&compact=1&task=1&detail=1");
    for (const [name, { bytes, gzip, ms }] of Object.entries({
      legacy,
      compact,
      detail,
    }))
      console.log("Snapshot", size, name, bytes, gzip, ms);
    assert.equal(legacy.data.tasks.length, size);
    assert.equal(detail.data.activity.length, 50);
    const older = await measure(
      `&compact=1&task=1&detail=1&beforeActivity=${detail.data.nextActivity}`,
    );
    assert.ok(older.data.activity[0].id < detail.data.activity.at(-1).id);
    assert.equal(compact.data.tasks[0].description, undefined);
    if (size === 10000) {
      const timings = [];
      for (let round = 0; round < 3; round++) {
        await Promise.all(
          Array.from({ length: 8 }, async () => {
            const start = performance.now();
            const response = await fetch(`${url}&compact=1`, {
              headers: { cookie: `sid=${sid}`, "accept-encoding": "gzip" },
            });
            assert.equal(response.status, 200);
            assert.equal((await response.json()).tasks.length, 8000);
            timings.push(performance.now() - start);
          }),
        );
      }
      const p95 = timings.sort((a, b) => a - b)[
        Math.ceil(timings.length * 0.95) - 1
      ];
      console.log(
        "10k compact board, 8 simultaneous reads, p95",
        Math.round(p95),
        "ms",
      );
      assert.ok(
        p95 < 5000,
        "10k compact board exceeds 5s under concurrent reads",
      );
    }
    if (size === 1000) {
      const all = await measure("&compact=1&archives=1&descriptions=1");
      const publicFields = ({
        num,
        description,
        archived,
        comments,
        title,
        status,
        version,
      }) => ({ num, description, archived, comments, title, status, version });
      assert.deepEqual(
        all.data.tasks.map(publicFields),
        legacy.data.tasks.map(publicFields),
      );
    }
    assert.equal(compact.data.tasks.length, size * 0.8);
    assert.ok(compact.bytes < legacy.bytes * 0.3);
    assert.ok(compact.gzip < legacy.gzip * 0.5);
    assert.equal(detail.data.tasks.length, 1);
    assert.ok(detail.bytes < 25000);
    assert.equal(
      detail.data.tasks[0].description,
      legacy.data.tasks[0].description,
    );
  }
  // A dense lane needs one rebalance. The next move uses the new gap.
  let priorRanks;
  for (const num of [9999, 9998]) {
    const start = performance.now();
    const response = await fetch(url, {
      method: "POST",
      headers: {
        cookie: `sid=${sid}`,
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        type: "move",
        num,
        version: 1,
        status: "Ready",
        before: 1,
      }),
    });
    assert.equal(response.status, 200, await response.text());
    console.log("Move", num, Math.round(performance.now() - start), "ms");
    const rows =
      await db`select num,position from tasks where project=${project.id} order by position,num`;
    if (num === 9999) priorRanks = rows;
    else {
      assert.deepEqual(
        rows.slice(0, 3).map((t) => t.num),
        [9999, 9998, 1],
      );
      const ranks = new Map(priorRanks.map((t) => [t.num, t.position]));
      assert.equal(
        rows.filter((t) => ranks.get(t.num) !== t.position).length,
        1,
      );
    }
  }
} finally {
  await db.end();
}
