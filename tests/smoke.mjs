import assert from "node:assert/strict";
import {
  apiError,
  session,
  workList,
  workResponse,
} from "../packages/contracts/api.ts";
import { projectSnapshot } from "../packages/contracts/tasks.ts";

const origin = "http://localhost:3000";
let cookie = "";
async function call(path, body, status = 200) {
  const r = await fetch(`${origin}/api/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { cookie, origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  assert.equal(r.status, status, path + JSON.stringify(data));
  cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  if (!r.ok) apiError.parse(data);
  else if (!body && path === "session") session.parse(data);
  else if (!body && /^projects\/[^/?]+(?:\?.*)?$/.test(path))
    projectSnapshot.parse(data);
  else if (path === "agent/work") (body ? workResponse : workList).parse(data);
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
const socket = new WebSocket(`ws://localhost:3000/api/v1/${path}/live`, {
  origin,
  headers: { cookie: viewerCookie },
});
const message = () =>
  once(socket, "message", { signal: AbortSignal.timeout(4000) });
await message();
const notification = message();
await call(path, create);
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
await call(path, { type: "comment", num: 1, text: "Hello" });
const board = await call(path);
assert.equal(board.activity[0].body, "Hello");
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
await call(planning, sprint);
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
await call(planning, { type: "limits", doing: 1, review: 1 });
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

import { catalog } from "../packages/contracts/catalog.ts";
import {
  checkPack,
  duplicate,
  projectPack,
} from "../packages/contracts/extensions.ts";

const extensions = `${path}/extensions`;
const library = () => call(`${path}?library=1`);
const install = (pack) => ({ action: "install", pack });
const remove = (slug) => ({ action: "remove", slug });
const preview = async (command) =>
  call(extensions, {
    command,
    preview: true,
    revision: (await library()).revision,
  });
const apply = async (command, report, status = 200) =>
  call(
    extensions,
    {
      command,
      preview: false,
      revision: report.revision,
      changes: report.changes,
    },
    status,
  );
const published = await call("extensions/schema");
assert.equal(published.additionalProperties, false);
const initial = await library();
assert.deepEqual(initial.installed, []);
const invalid = install({ ...catalog[0], script: "unrecognized" });
await call(
  extensions,
  { command: invalid, revision: initial.revision, preview: true },
  400,
);
const sessionCookie = cookie;
cookie = viewerCookie;
await call(
  extensions,
  { command: install(catalog[0]), revision: initial.revision, preview: true },
  403,
);
cookie = sessionCookie;
const portable = projectPack(initial.settings, "Project");
assert.deepEqual(checkPack(portable), []);
for (const pack of catalog) {
  const command = install(pack);
  const report = await preview(command);
  assert.deepEqual(report.conflicts, []);
  assert.equal(
    (await library()).installed.some((i) => i.slug === pack.slug),
    false,
  );
  await apply(command, report);
  await apply(command, report, 409);
  assert.ok((await preview(command)).conflicts.length);
}
const full = await library();
assert.equal(full.installed.length, catalog.length);
assert.ok(full.settings.layouts.find((l) => l.name === "Quality checks"));
assert.deepEqual((await call(`projects/${second.id}?library=1`)).installed, []);
const fork = duplicate(catalog[1], "Copy");
assert.deepEqual(checkPack(fork), []);
assert.ok(fork.columns.some((c) => c.id === fork.templates[0].status));
const copyCommand = install(fork);
await apply(copyCommand, await preview(copyCommand));
const copyRemoval = remove(fork.slug);
const unused = await preview(copyRemoval);
const example = await call(path, {
  type: "create",
  fields: { title: "Keep this task", status: fork.columns[0].id },
});
await apply(copyRemoval, unused, 409);
const used = await preview(copyRemoval);
assert.ok(used.changes.some((c) => c.startsWith("Keep")));
await apply(copyRemoval, used);
const after = await library();
assert.equal(
  after.tasks.find((t) => t.num === example.num).status,
  fork.columns[0].id,
);
assert.ok(after.settings.columns.some((c) => c.id === fork.columns[0].id));
const bdd = catalog.find((c) => c.slug === "bdd");
const bddField = bdd.fields[0].id;
const qaTask = await call(path, {
  type: "create",
  fields: { title: "Test", extras: { [bddField]: "Passed" } },
});
const uninstall = remove(bdd.slug);
await apply(uninstall, await preview(uninstall));
const kept = await library();
assert.ok(kept.settings.fields.find((f) => f.id === bddField).archived);
assert.equal(
  kept.tasks.find((t) => t.num === qaTask.num).extras[bddField],
  "Passed",
);
await apply(install(bdd), await preview(install(bdd)));
assert.equal(
  (await library()).settings.fields.find((f) => f.id === bddField).archived,
  false,
);
const reinstallReport = await preview(copyCommand);
assert.deepEqual(reinstallReport.conflicts, []);
assert.ok(reinstallReport.changes.some((c) => c.startsWith("Reuse existing")));
await apply(copyCommand, reinstallReport);
const settingsBeforeEdit = await library();
const changed = settingsBeforeEdit.settings.templates.find(
  (t) => t.id === fork.templates[0].id,
);
changed.title = "Local edits";
await call(settingsPath, {
  revision: settingsBeforeEdit.revision,
  settings: settingsBeforeEdit.settings,
});
const keep = await preview(copyRemoval);
await apply(copyRemoval, keep);
const retained = await library();
assert.equal(
  retained.settings.templates.find((t) => t.id === changed.id).title,
  "Local edits",
);
assert.ok(retained.settings.columns.some((c) => c.id === fork.columns[0].id));
const sessions = await call("sessions");
const own = sessions.find((s) => s.current);
assert.ok(own && sessions.every((s) => !("token" in s)));
const ownerCookie = cookie;
cookie = viewerCookie;
await call("sessions", { action: "revoke", id: own.id }, 404);
cookie = ownerCookie;
await call("sessions", { action: "revokeAll" });
cookie = ownerCookie;
await call("sessions", undefined, 401);
console.log("Smoke passed");
