import assert from "node:assert/strict";
import test from "node:test";
import { emptyFilters, selectTasks } from "../apps/web/board/filters.ts";
import { altShortcut, commandShortcut } from "../apps/web/labels.ts";
import { subscribeToProject } from "../apps/web/sync/projectConnection.ts";
import {
  mergeDetail,
  reuseSnapshot,
  snapshotParams,
} from "../apps/web/sync/snapshotData.ts";
import { availableLabels } from "../apps/web/tasks/labels.ts";
import { taskFormCommand } from "../apps/web/tasks/taskForm.ts";
import { fixture } from "./fixture.mjs";

test("shortcut labels follow the platform", () => {
  assert.equal(altShortcut("C", "macOS"), "⌥ C");
  assert.equal(altShortcut("C", "MacIntel"), "⌥ C");
  assert.equal(altShortcut("C", "iOS"), "⌥ C");
  assert.equal(altShortcut("C", "Windows"), "Alt + C");
  assert.equal(altShortcut("C", "Linux x86_64"), "Alt + C");
  assert.equal(commandShortcut("macOS"), "⌘ K");
  assert.equal(commandShortcut("Linux x86_64"), "Ctrl K");
});

test("board filters combine project code, labels, sprint and layout restrictions", () => {
  const { data } = fixture();
  const task = {
    ...data.tasks[0],
    labels: " Design,QA, Design ",
    sprint: 7,
    assignee: "sam",
  };
  data.tasks = [task, { ...task, num: 2, archived: true, labels: "QA,UX" }];
  assert.deepEqual(availableLabels(data.tasks), ["Design", "QA", "UX"]);
  const options = {
    scope: "7",
    query: "fil-1",
    backlog: false,
    archive: false,
    mine: false,
    user: "sam",
    extra: { ...emptyFilters, label: "Design" },
    layout: { mine: true, priority: "Low" },
  };
  assert.deepEqual(selectTasks(data, options), [task]);
  for (const change of [
    { scope: "8" },
    { user: "alex" },
    { query: "fil-2" },
    { backlog: true },
    { archive: true },
    { layout: { priority: "High" } },
  ]) {
    assert.deepEqual(selectTasks(data, { ...options, ...change }), []);
  }
});
test("task serialization preserves omission, explicit clears and multiselect values", () => {
  const { data } = fixture();
  const field = crypto.randomUUID();
  data.settings.fields.push({
    id: field,
    kind: "Multi-select",
    archived: false,
  });
  const draft = {
    ...data.tasks[0],
    points: 3,
    labels: "QA, UX",
    extras: { [field]: ["A", "B"] },
  };
  const form = new FormData();
  for (const key of ["title", "description", "priority", "status", "points"])
    form.set(key, String(draft[key]));
  form.set("labels", "QA,UX");
  form.append(field, "A");
  form.append(field, "B");
  const command = () =>
    taskFormCommand(form, draft, draft.description, data.settings, 8);
  assert.equal(command(), undefined);
  form.delete(field);
  form.set("points", "");
  assert.deepEqual(command(), {
    type: "edit",
    num: 1,
    version: 1,
    revision: 8,
    fields: { points: null, extras: { [field]: [] } },
  });
  const created = taskFormCommand(
    form,
    { ...draft, num: 0 },
    "",
    data.settings,
    8,
  );
  assert.equal(created.type, "create");
  assert.equal(created.fields.title, draft.title);
});
test("task detail merges preserve other cards, metadata and comment counts", () => {
  const { data } = fixture();
  const first = { ...data.tasks[0], comments: 3 };
  const second = { ...first, num: 2 };
  data.tasks = [first, second];
  const result = mergeDetail(data, {
    tasks: [{ num: 1, title: "New" }],
    activity: [],
    nextActivity: 7,
  });
  assert.equal(result.tasks[0].comments, 3);
  assert.equal(result.tasks[0].title, "New");
  assert.equal(result.tasks[1], second);
  assert.equal(result.nextActivity, 7);
  assert.equal(result.settings, data.settings);
  assert.equal(first.title, "Initial");
});
test("detail requests only use task pagination and planning retains lazy history", () => {
  const options = { archives: true, descriptions: true };
  assert.deepEqual(
    Object.fromEntries(snapshotParams("planning", 9, options, 11)),
    {
      view: "planning",
      compact: "1",
      task: "9",
      detail: "1",
      beforeActivity: "11",
      history: "lazy",
    },
  );
  assert.deepEqual(Object.fromEntries(snapshotParams("board", 0, options)), {
    view: "board",
    compact: "1",
    archives: "1",
    descriptions: "1",
  });
});

test("connection cleanup cancels scheduled fetches and detaches listeners", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const listeners = new EventTarget();
  let socket;
  const globals = {
    window: Object.assign(listeners, { setTimeout }),
    location: new URL("https://filo.test/"),
    navigator: { onLine: true },
    WebSocket: class {
      closed = false;
      close() {
        this.closed = true;
      }
      constructor(url) {
        assert.equal(url.href, "wss://filo.test/api/v1/projects/A/live");
        socket = this;
      }
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  let reads = 0;
  const stop = subscribeToProject(
    "projects/A",
    () => {
      reads++;
    },
    () => {},
    () => {},
  );
  socket.onopen();
  t.mock.timers.tick(55);
  assert.equal(reads, 0);
  socket.onmessage({ data: "ready" });
  socket.onmessage({ data: "ready" });
  t.mock.timers.tick(250);
  assert.equal(reads, 1);
  socket.onmessage();
  socket.onmessage();
  t.mock.timers.tick(100);
  assert.equal(reads, 2);
  socket.onmessage();
  stop();
  listeners.dispatchEvent(new Event("focus"));
  t.mock.timers.tick(30000);
  assert.equal(reads, 2);
  assert.equal(socket.closed, true);
  assert.equal(socket.onmessage, null);
});

test("unchanged snapshots retain identity but comment changes invalidate the board", () => {
  const data = { tasks: [{ num: 1, comments: 0 }], revision: 1 };
  const copy = structuredClone(data);
  assert.equal(reuseSnapshot(undefined, data), data);
  assert.equal(reuseSnapshot(data, copy), data);
  copy.tasks[0].comments++;
  assert.equal(reuseSnapshot(data, copy), copy);
});

import { retainsAccess } from "../apps/web/sessionAccess.ts";

test("session refresh checks the active project and recovery checks every prior grant", () => {
  const { session } = fixture();
  const active = [session.projects[0]];
  const next = structuredClone(session);
  next.projects.pop();
  assert.ok(retainsAccess(session, next, active));
  assert.equal(retainsAccess(session, next, session.projects), false);
  next.projects[0].role = "Viewer";
  assert.equal(retainsAccess(session, next, active), false);
  for (const user of [
    undefined,
    { ...session.user, id: "other" },
    { ...session.user, role: "Member" },
  ]) {
    assert.equal(retainsAccess(session, { ...session, user }, []), false);
  }
  assert.equal(retainsAccess(undefined, session, []), false);
  assert.ok(retainsAccess(session, structuredClone(session), session.projects));
});
