import assert from "node:assert/strict";
import { apiError, session } from "../packages/contracts/api.ts";
import {
  detailSnapshot,
  projectSnapshot,
} from "../packages/contracts/tasks.ts";

const origin = "http://localhost:3000";
let cookie = "";
async function call(path, body, status = 200, key) {
  const r = await fetch(`${origin}/api/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      cookie,
      origin,
      "Content-Type": "application/json",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  assert.equal(r.status, status, path + JSON.stringify(data));
  cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  if (!r.ok) apiError.parse(data);
  else if (!body && path === "session") session.parse(data);
  else if (!body && path.includes("detail=1")) detailSnapshot.parse(data);
  else if (!body && /^projects\/[^/?]+(?:\?.*)?$/.test(path))
    projectSnapshot.parse(data);
  return data;
}
const owner = {
  email: "owner@example.org",
  password: "example-password",
  key: "test",
  org: "Test",
  project: "Design",
  name: "Owner",
};
assert.equal((await call("session")).setup, true);
await call("auth/setup", { ...owner, key: "wrong" }, 403);
await call("auth/setup", owner);
const project = (await call("session")).projects[0].id;
const { link } = await call("invites", { project, role: "Viewer" });
await call("auth/logout", {});
assert.equal((await call("session")).user, undefined);
await call("auth/login", owner);
await call("auth/logout", {});
const viewer = {
  ...owner,
  email: "viewer@example.org",
  key: link.split("=")[1],
};
await call("auth/join", viewer);
assert.equal((await call("session")).projects[0].role, "Viewer");
await call("invites", { project, role: "Admin" }, 403);
await call("auth/join", viewer, 403);

import { once } from "node:events";
import WebSocket from "ws";

const path = `projects/${project}`;
const create = { type: "create", fields: { title: "Test" } };
await call(path, create, 403);
const viewerCookie = cookie;
await call("auth/login", owner);
const second = await call("projects", { name: "Second", code: "SEC" });
assert.equal(
  (await call("projects", { name: "Second", code: "DUP" }, 409)).id,
  "projectNameTaken",
);
assert.equal(
  (await call("projects", { name: "Another", code: "SEC" }, 409)).id,
  "projectCodeTaken",
);

const socket = new WebSocket(`ws://localhost:3000/api/v1/${path}/live`, {
  origin,
  headers: { cookie: viewerCookie },
});
const message = () =>
  once(socket, "message", { signal: AbortSignal.timeout(4000) });
await message();
const notification = message();
const creationKey = crypto.randomUUID();
const created = await Promise.all([
  call(path, create, 200, creationKey),
  call(path, create, 200, creationKey),
]);
assert.deepEqual(created, [{ num: 1 }, { num: 1 }]);
assert.equal(
  (
    await call(
      path,
      { type: "create", fields: { title: "Different" } },
      409,
      creationKey,
    )
  ).id,
  "operationConflict",
);
await notification;
socket.close();
await call(path, create);
await call(path, {
  type: "move",
  num: 2,
  version: 1,
  status: "Ready",
  before: 1,
});
assert.deepEqual(
  (await call(path)).tasks.map((t) => t.num),
  [2, 1],
);
const orderedBoard = await call(path);
await call(path, {
  type: "move",
  num: 2,
  version: 2,
  status: "Ready",
  before: 1,
});
await call(path, {
  type: "move",
  num: 1,
  version: 1,
  status: "Ready",
  before: null,
});
const unchangedBoard = await call(path);
assert.deepEqual(unchangedBoard.tasks, orderedBoard.tasks);
assert.deepEqual(unchangedBoard.activity, orderedBoard.activity);
await call(
  path,
  { type: "move", num: 2, version: 1, status: "Done", before: null },
  409,
);
await call(path, {
  type: "move",
  num: 2,
  version: 2,
  status: "Done",
  before: null,
});
await call(path, {
  type: "edit",
  num: 2,
  version: 3,
  fields: { title: "Updated", due: "2027-01-03", archived: true },
});
const commentKey = crypto.randomUUID();
for (let i = 0; i < 2; i++)
  await call(path, { type: "comment", num: 1, text: "Hello" }, 200, commentKey);
const board = await call(path);
assert.equal(board.activity[0].body, "Hello");
assert.equal(
  board.activity.filter((entry) => entry.kind === "comment").length,
  1,
);
assert.equal(board.tasks.find((t) => t.num === 2).due, "2027-01-03");
assert.equal(board.tasks.find((t) => t.num === 2).archived, true);
cookie = viewerCookie;
await call(`projects/${second.id}`, undefined, 403);
await call("auth/login", owner);
await call(`projects/${second.id}/members`, {
  email: viewer.email,
  role: "Member",
});
cookie = viewerCookie;
await call(`projects/${second.id}`, create);
await call(path, create, 403);
const planning = `${path}/planning`;
const sprint = {
  type: "plan",
  name: "Launch",
  goal: "Ship",
  capacity: 8,
  starts: "2026-12-30",
  ends: "2027-01-12",
};
await call(planning, sprint, 403);
await call(`projects/${second.id}/planning`, sprint, 403);
await call("auth/login", owner);
await call(planning, { ...sprint, ends: "2026-01-01" }, 409);
const planKey = crypto.randomUUID();
for (let i = 0; i < 2; i++) await call(planning, sprint, 200, planKey);
assert.equal((await call(path)).sprints.length, 1);
await call(planning, { ...sprint, name: "Next" });
const [first, next] = (await call(path)).sprints;
await call(path, {
  type: "create",
  fields: { title: "Backlog item", points: 5, status: "Backlog" },
});
await call(planning, {
  type: "assign",
  to: first.id,
  items: [
    { num: 1, version: 1 },
    { num: 3, version: 1 },
  ],
});
await call(
  planning,
  { type: "assign", to: null, items: [{ num: 3, version: 1 }] },
  409,
);
await call(planning, { type: "start", sprint: first.id });
await call(planning, { type: "start", sprint: next.id }, 409);
const limits = {
  type: "limits",
  revision: (await call(path)).revision,
  doing: 1,
  review: 1,
};
await call(planning, limits);
assert.equal(
  (
    await call(
      path,
      {
        type: "edit",
        num: 3,
        version: 2,
        revision: limits.revision,
        fields: { title: "Stale" },
      },
      409,
    )
  ).id,
  "settingsChangedReload",
);
assert.equal(
  (await call(`${path}?view=board&compact=1&task=3&detail=1`)).revision,
  limits.revision + 1,
);
assert.equal(
  (await call(planning, { ...limits, doing: 5 }, 409)).id,
  "settingsChangedReload",
);
assert.equal((await call(path)).doing, 1);
await call(planning, { type: "limits", doing: 5, review: 1 }, 400);
const progress = {
  type: "move",
  status: "In progress",
  num: 3,
  version: 2,
  before: null,
};
await call(path, progress);
await call(path, { ...progress, num: 1 }, 409);
await call(
  path,
  { type: "create", fields: { title: "Overflow", status: "In progress" } },
  409,
);
await call(path, { ...progress, version: 3, status: "Done" });
const active = await call(path);
assert.equal(active.sprints[0].committed, 5);
assert.deepEqual(
  active.burn.map((b) => b.remaining),
  [5, 0],
);
assert.ok(active.flow.hours >= 0);
const archived = await call(path, {
  type: "create",
  fields: { title: "Historical" },
});
await call(planning, {
  type: "assign",
  to: first.id,
  items: [{ num: archived.num, version: 1 }],
});
await call(path, {
  type: "edit",
  num: archived.num,
  version: 2,
  fields: { archived: true },
});
await call(planning, { type: "close", sprint: first.id, to: next.id });
const report = await call(path);
assert.equal(report.tasks.find((t) => t.num === archived.num).sprint, first.id);
assert.equal(report.sprints[0].delivered, 5);
assert.equal(report.tasks.find((t) => t.num === 1).sprint, next.id);
await call(planning, { type: "start", sprint: next.id });
await call(planning, { type: "close", sprint: next.id, to: null });
assert.equal(
  (await call(path)).tasks.find((t) => t.num === 1).status,
  "Backlog",
);
const settingsPath = `${path}/settings`;
const snap = await call(path);
const config = snap.settings;
const field = crypto.randomUUID(),
  stage = crypto.randomUUID();
config.fields.push({
  id: field,
  name: "Platform",
  kind: "Select",
  options: "Web, Mobile",
  required: true,
  archived: false,
});
config.columns.push({
  id: stage,
  name: "Released",
  color: "#113355",
  complete: true,
  blocked: [],
  limit: 0,
});
config.columns.find((c) => c.id === "Ready").blocked = ["Done", "Backlog"];
config.columns.find((c) => c.id === "In progress").name = "Building";
config.templates.push({
  id: crypto.randomUUID(),
  name: "Issue",
  title: "Bug",
  description: "Reproduce",
  labels: "QA",
  priority: "High",
  status: "Ready",
});
config.layouts.push({
  id: crypto.randomUUID(),
  name: "Focus",
  visible: ["Ready", "Done"],
  group: "Priority",
  priority: "All",
  mine: false,
  compact: false,
  show: [field],
});
const update = { settings: config, revision: snap.revision };
cookie = viewerCookie;
await call(settingsPath, update, 403);
await call("auth/login", owner);
await call(settingsPath, update);
await call(settingsPath, update, 409);
await call(path, create, 400);
await call(
  path,
  {
    type: "create",
    fields: { title: "Invalid", extras: { [field]: "Linux" } },
  },
  400,
);
const card = await call(path, {
  type: "create",
  fields: { title: "Custom", extras: { [field]: "Web" }, points: 3 },
});
const change = {
  type: "move",
  num: card.num,
  version: 1,
  status: "Done",
  before: null,
};
await call(path, change, 409);
await call(
  planning,
  { type: "assign", to: null, items: [{ num: card.num, version: 1 }] },
  409,
);
await call(planning, { ...sprint, name: "Release" });
const release = (await call(path)).sprints.find((s) => s.name === "Release");
await call(planning, {
  type: "assign",
  to: release.id,
  items: [{ num: card.num, version: 1 }],
});
await call(planning, { type: "start", sprint: release.id });
await call(path, { ...change, version: 2, status: stage });
await call(planning, { type: "close", sprint: release.id, to: null });
const custom = await call(path);
assert.equal(custom.sprints.find((s) => s.id === release.id).delivered, 3);
assert.equal(custom.tasks.find((t) => t.num === card.num).extras[field], "Web");
config.columns.pop();
config.fields[0].archived = true;
update.revision = custom.revision;
await call(settingsPath, update, 400);
await call(settingsPath, { ...update, migrate: { [stage]: "Done" } });
const migrated = (await call(path)).tasks.find((t) => t.num === card.num);
assert.equal(migrated.status, "Done");
assert.equal(migrated.extras[field], "Web");
const latest = await call(path);
const allTypes = [
  "Text",
  "Number",
  "Checkbox",
  "Date",
  "Multi-select",
  "Member",
];
const values = [
  "Details",
  "3.5",
  "true",
  "2027-01-21",
  ["One", "Two"],
  latest.people[0].id,
];
const extras = {};
for (const [i, kind] of allTypes.entries()) {
  const id = crypto.randomUUID();
  latest.settings.fields.push({
    id,
    name: kind,
    kind,
    options: kind === "Multi-select" ? "One, Two" : "",
    archived: false,
    required: false,
  });
  extras[id] = values[i];
}
await call(settingsPath, {
  revision: latest.revision,
  settings: latest.settings,
});
const all = await call(path, {
  type: "create",
  fields: { title: "All field types", extras },
});
const roundTrip = (await call(path)).tasks.find((t) => t.num === all.num);
assert.deepEqual(roundTrip.extras, extras);
await call(
  path,
  {
    type: "edit",
    num: all.num,
    version: 1,
    fields: {
      title: "All field types",
      extras: {
        ...extras,
        [latest.settings.fields.at(-1).id]: crypto.randomUUID(),
      },
    },
  },
  400,
);
assert.equal(
  (await call(path)).tasks.find((t) => t.num === all.num).version,
  1,
);

const sessions = await call("sessions");
const own = sessions.find((s) => s.current);
assert.ok(own && sessions.every((s) => !("token" in s)));
const ownerCookie = cookie;
const accessPath = `projects/${second.id}/access`;
const [regular] = (await call(accessPath)).members;
assert.equal(regular.email, viewer.email);
const roleChange = {
  action: "member",
  previous: "Member",
  id: regular.id,
  role: "Lead",
};
cookie = viewerCookie;
await call(accessPath, undefined, 403);
await call(accessPath, roleChange, 403);
cookie = ownerCookie;
await call(accessPath, roleChange);
await call(accessPath, roleChange, 409);
cookie = viewerCookie;
await call(accessPath, undefined, 403);
await call(`projects/${second.id}`, {
  type: "create",
  fields: { title: "Assigned", assignee: regular.id },
});
cookie = ownerCookie;
await call(accessPath, { ...roleChange, previous: "Lead", role: "Viewer" });
assert.equal(
  (await call(`projects/${second.id}`)).tasks.find(
    (t) => t.title === "Assigned",
  ).assignee,
  null,
);
cookie = viewerCookie;
await call(`projects/${second.id}`, create, 403);
cookie = ownerCookie;
await call(accessPath, { ...roleChange, previous: "Viewer", role: null });
cookie = viewerCookie;
await call(`projects/${second.id}`, undefined, 403);
await call(path);
cookie = ownerCookie;
const adminLink = (await call("invites", { project, role: "Admin" })).link;
await call("auth/join", {
  ...owner,
  key: adminLink.split("=")[1],
  email: "admin@example.org",
});
const adminCookie = cookie;
cookie = ownerCookie;
await call("invites", { project, role: "Admin" });
const listPath = `${path}/access`;
const pending = (await call(listPath)).invites.find((i) => i.role === "Admin");
assert.deepEqual(Object.keys(pending).sort(), ["expires", "id", "role"]);
const revoke = { action: "revoke", id: pending.id };
await call(accessPath, revoke, 404);
cookie = adminCookie;
assert.ok(!(await call(listPath)).invites.some((i) => i.role === "Admin"));
await call(listPath, revoke, 404);
await call("invites", { project, role: "Admin" }, 403);
const disposable = (await call("invites", { project, role: "Viewer" })).link;
const invitation = (await call(listPath)).invites.find(
  (i) => i.role === "Viewer",
);
await call(listPath, { action: "revoke", id: invitation.id });
await call("auth/join", { ...viewer, key: disposable.split("=")[1] }, 403);
cookie = ownerCookie;
await call(listPath, revoke);
await call(listPath, revoke, 404);
cookie = viewerCookie;
await call("sessions", { action: "revoke", id: own.id }, 404);
cookie = ownerCookie;
await call("sessions", { action: "revokeAll" });
cookie = ownerCookie;
await call("sessions", undefined, 401);
console.log("Smoke passed");
