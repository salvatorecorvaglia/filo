import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  authorization,
  checkWriter,
  lockManagement,
} from "../apps/server/access.ts";
import { snapshot } from "../apps/server/snapshot.ts";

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
test("queued writes recheck current project privileges after locking", async () => {
  const member = { id: randomUUID(), role: "Member" };
  const project = randomUUID();
  for (const role of ["Lead", "Member", "Viewer", null]) {
    const tx = async () => (role ? [{ role }] : []);
    for (const planning of [false, true]) {
      const attempt = checkWriter(tx, project, member, planning);
      if (role === "Lead" || (!planning && role === "Member")) await attempt;
      else await assert.rejects(attempt, { statusCode: 403 });
    }
  }
  for (const role of ["Admin", "Owner"])
    await checkWriter(null, project, { ...member, role }, true);
});

test("project managers lead and manage while commenters only comment", async () => {
  const params = { id: randomUUID() };
  let membership = "Manager";
  const { access } = authorization(async ([query]) =>
    query.includes("memberships")
      ? [{ role: membership }]
      : [{ role: "Member", id: "u" }],
  );
  const manager = await access(params, "sid", true);
  assert.equal(manager.lead, true);
  assert.equal(manager.manage, true);
  membership = "Lead";
  const lead = await access(params, "sid", true);
  assert.equal(lead.lead, true);
  assert.equal(lead.manage, false);
  membership = "Commenter";
  const commenter = await access(params, "sid", true);
  assert.equal(commenter.lead, false);
  assert.equal(commenter.manage, false);
  membership = "Viewer";
  await assert.rejects(access(params, "sid", true), { statusCode: 403 });

  const member = { id: randomUUID(), role: "Member" };
  const project = randomUUID();
  for (const role of [
    "Lead",
    "Manager",
    "Member",
    "Commenter",
    "Viewer",
    null,
  ]) {
    const tx = async () => (role ? [{ role }] : []);
    for (const [lead, comment] of [
      [false, false],
      [false, true],
      [true, false],
    ]) {
      const allowed =
        role === "Lead" ||
        role === "Manager" ||
        (role === "Member" && !lead) ||
        (role === "Commenter" && comment && !lead);
      const attempt = checkWriter(tx, project, member, lead, comment);
      if (allowed) await attempt;
      else await assert.rejects(attempt, { statusCode: 403 });
    }
  }
});
test("management checks the original session after locking even for admins", async () => {
  const user = { id: randomUUID(), role: "Admin" };
  for (const [active, statusCode] of [
    [[], 401],
    [[{ role: "Member" }], 403],
    [[{ role: "Admin" }], 200],
  ]) {
    const order = [];
    const tx = async ([query], ...args) => {
      if (query.includes("from projects")) {
        order.push("lock");
        return [{}];
      }
      order.push("session");
      assert.deepEqual(args, [user.id, "hash"]);
      return active;
    };
    const attempt = lockManagement(tx, randomUUID(), user, "hash");
    if (statusCode === 200) await attempt;
    else await assert.rejects(attempt, { statusCode });
    assert.deepEqual(order, ["lock", "session"]);
  }
});

test("snapshot rejects revoked membership inside its read transaction", async () => {
  const db = {
    begin(mode, run) {
      assert.equal(mode, "isolation level repeatable read");
      return run(async ([query]) => {
        if (query.includes("sessions")) return [{ role: "Member" }];
        if (query.includes("memberships")) return [];
        throw Error("Read project data after revocation");
      });
    },
  };
  await assert.rejects(
    snapshot(
      db,
      {
        id: randomUUID(),
        user: { id: randomUUID(), role: "Member" },
        role: "Lead",
        sessionHash: "hash",
        admin: false,
      },
      {},
    ),
    { statusCode: 403 },
  );
});

test("authorized snapshots verify scope before returning board, detail and planning data", async () => {
  const context = {
    id: randomUUID(),
    user: { id: randomUUID(), role: "Member" },
    role: "Lead",
    sessionHash: "hash",
    admin: false,
  };
  const queries = [];
  const db = {
    begin(_, run) {
      return run((strings) => {
        const query = strings.join(" ");
        if (!query.startsWith("select")) return query;
        queries.push(query);
        if (query.includes("sessions")) return [{ role: context.user.role }];
        if (
          query.includes("from memberships where project") &&
          query.startsWith("select role")
        )
          return [{ role: "Lead" }];
        if (query.includes("from projects"))
          return [{ revision: 3, settings: null, doing: 0, review: 0 }];
        if (query.includes("from activity"))
          return Array.from({ length: 51 }, (_, i) => ({ id: 100 - i }));
        if (query.startsWith("select comment_count"))
          return [{ num: 1, comments: 4, due_text: null }];
        if (query.includes("from burn join")) return [{ remaining: 3 }];
        if (query.includes("throughput"))
          return [{ throughput: 5, hours: null }];
        return [];
      });
    },
  };
  const board = await snapshot(db, context, { view: "board", compact: "1" });
  assert.match(queries[0], /sessions/);
  assert.match(queries[1], /memberships/);
  assert.match(queries[2], /from projects/);
  assert.equal(board.tasks[0].comments, 4);
  assert.deepEqual(board.activity, []);
  const detail = await snapshot(db, context, {
    view: "board",
    compact: "1",
    task: 1,
    detail: "1",
    beforeActivity: 101,
  });
  assert.equal(detail.activity.length, 50);
  assert.equal(detail.nextActivity, 51);
  assert.equal(detail.revision, 3);
  const planning = await snapshot(db, context, {
    view: "planning",
    compact: "1",
    archives: "1",
    descriptions: "1",
    history: "lazy",
  });
  assert.deepEqual(planning.burn, []);
  assert.equal(planning.flow.throughput, 5);
  queries.length = 0;
  context.user.role = "Owner";
  const legacy = await snapshot(
    db,
    { ...context, user: { ...context.user, role: "Owner" }, admin: true },
    {},
  );
  assert.match(queries[0], /sessions/);
  assert.match(queries[1], /from projects/);
  assert.equal(legacy.activity.length, 51);
  assert.equal(legacy.burn[0].remaining, 3);
});

test("management lock allows project managers and rechecks their membership", async () => {
  const user = { id: randomUUID(), role: "Member" };
  for (const [membership, statusCode] of [
    ["Manager", 200],
    ["Lead", 403],
    ["Viewer", 403],
    [null, 403],
  ]) {
    const order = [];
    const tx = async ([query]) => {
      if (query.includes("from projects")) {
        order.push("lock");
        return [{}];
      }
      if (query.includes("join sessions")) {
        order.push("session");
        return [{ role: "Member" }];
      }
      if (query.includes("from memberships")) {
        order.push("membership");
        return membership ? [{ role: membership }] : [];
      }
      throw Error(query);
    };
    const attempt = lockManagement(tx, randomUUID(), user, "hash");
    if (statusCode === 200) await attempt;
    else await assert.rejects(attempt, { statusCode });
    assert.deepEqual(order, ["lock", "session", "membership"]);
  }
});
