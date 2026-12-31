import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import postgres from "postgres";
import { personas } from "../packages/contracts/agents.ts";
import {
  apiError,
  session,
  workList,
  workResponse,
} from "../packages/contracts/api.ts";
import {
  compactSnapshot,
  detailSnapshot,
  projectSnapshot,
} from "../packages/contracts/tasks.ts";
import { server } from "./mock.mjs";

const origin = "http://localhost:3000";
let cookie = "";
async function call(path, body, status = 200, token) {
  const r = await fetch(`${origin}/api/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : { cookie, origin }),
    },
    body: JSON.stringify(body),
  });
  const value = await r.json();
  assert.equal(
    r.status,
    status,
    `${path} ${JSON.stringify(value).slice(0, 200)}`,
  );
  if (!token) cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  if (!r.ok) apiError.parse(value);
  else if (!body && path === "session") session.parse(value);
  else if (!body && /^projects\/[^/?]+(?:\?.*)?$/.test(path))
    (path.includes("detail=1")
      ? detailSnapshot
      : path.includes("compact=1")
        ? compactSnapshot
        : projectSnapshot
    ).parse(value);
  else if (path === "agent/work") (body ? workResponse : workList).parse(value);
  return value;
}
await call("auth/login", {
  email: "owner@example.org",
  password: "example-password",
});
const owner = cookie;
const { id } = await call("projects", {
  name: "Agent collaboration",
  code: "AIX",
});
const path = `projects/${id}`;
const agent = (body, status) => call(`${path}/agents`, body, status);
const work = (token, body, status) => call("agent/work", body, status, token);
const card = async (fields) =>
  (await call(path, { type: "create", fields })).num;
const getTask = async (num) =>
  (await call(path)).tasks.find((t) => t.num === num);
const waitFor = async (check, state = "review") => {
  for (let i = 0; i < 24; i++) {
    const r = (await call(path)).runs.find(check);
    if (r?.state === state) return r;
    if (r?.state === "failed") throw Error(r.error);
    await sleep(350);
  }
  throw Error("Run timeout");
};
await call(`${path}/members`, { email: "viewer@example.org", role: "Viewer" });
await call("auth/login", {
  email: "viewer@example.org",
  password: "example-password",
});
await agent({ action: "pause", paused: true }, 403);
const viewerCookie = cookie;
cookie = owner;
const settings = {
  model: "mock",
  endpoint: "http://127.0.0.1:5555/v1",
  key: "test-secret",
  timeout: 5,
  retries: 0,
  workers: 2,
};
await agent(
  {
    action: "configure",
    settings: { ...settings, endpoint: "http://untrusted.invalid/v1" },
  },
  400,
);
const writes = await Promise.all(
  [1, 2].map(() =>
    fetch(`${origin}/api/v1/${path}/agents`, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "configure", settings }),
    }),
  ),
);
assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
await Promise.all(writes.map((r) => r.json()));
await agent({
  action: "configure",
  settings: { ...settings, revision: 1, key: "", timeout: 6 },
});
await agent(
  {
    action: "configure",
    settings: {
      ...settings,
      revision: 2,
      endpoint: "http://localhost:5555/v1",
      key: "",
    },
  },
  409,
);
await agent({ action: "test" });
for (const p of [
  ...personas,
  { ...personas[0], name: "Bot", mode: "External" },
])
  await agent({ action: "save", profile: { ...p, enabled: true } });
cookie = viewerCookie;
const limited = await call(path);
assert.deepEqual(limited.provider, { model: "mock" });
assert.ok(limited.agents.every((a) => !("instructions" in a)));
cookie = owner;
const snapshot = await call(path);
assert.ok(!JSON.stringify(snapshot).includes(settings.key));
const [ada, bot, _leo, mira] = snapshot.agents;
const num = await card({ title: "Sign in", assignee: ada.id });
const qa = await waitFor((r) => r.num === num);
assert.equal(qa.tokens, 42);
const boardSummary = await call(`${path}?view=board`);
assert.equal(boardSummary.runs.find((run) => run.id === qa.id).output, null);
const details = await call(`${path}?view=board&task=${num}`);
assert.deepEqual(
  details.runs.find((run) => run.id === qa.id).output,
  qa.output,
);
assert.equal(qa.output.scenarios[0].title, "Valid input");
assert.equal((await getTask(num)).status, "Review");
await agent({ action: "complete", run: qa.id, version: qa.version + 1 }, 409);
await agent({ action: "complete", run: qa.id, version: qa.version });
assert.equal((await getTask(num)).status, "Done");
await agent({ action: "complete", run: qa.id }, 409);
// A single INSERT deliberately gives the history rows identical timestamps.
const historyDb = postgres();
try {
  await historyDb`insert into runs(project,agent,num,version,state,requester)
 select project,${bot.id},num,version,'cancelled',requester from runs cross join generate_series(1,27) where id=${qa.id}`;
  const paged = `${path}?view=agents&runAgent=${bot.id}`;
  const first = await call(paged);
  assert.equal(first.runs.length, 25);
  const compact = await call(`${paged}&compact=1`);
  assert.deepEqual(compact.runs, first.runs);
  assert.deepEqual(
    compact.tasks.map((t) => t.num),
    [first.runs[0].num],
  );
  const taskPage = await call(
    `${path}?view=board&compact=1&detail=1&task=${first.runs[0].num}`,
  );
  assert.equal(taskPage.runs.length, 25);
  assert.equal(taskPage.nextRun, taskPage.runs.at(-1).id);
  assert.equal(first.nextRun, first.runs.at(-1).id);
  await historyDb`insert into runs(project,agent,num,version,state,requester)
 select project,${bot.id},num,version,'cancelled',requester from runs where id=${qa.id}`;
  const second = await call(`${paged}&beforeRun=${first.nextRun}`);
  assert.equal(second.runs.length, 2);
  assert.equal(second.nextRun, undefined);
  const results = [...first.runs, ...second.runs];
  assert.equal(new Set(results.map((r) => r.id)).size, 27);
  assert.ok(results.every((r) => r.agent === bot.id));
  assert.ok((await call(path)).runs.length >= 29);
  await call(`${paged}&beforeRun=invalid`, undefined, 400);
} finally {
  await historyDb.end();
}
const story = await card({ title: "Refine this" });
await call(path, { type: "comment", num: story, text: "@Leo add criteria" });
const draft = await waitFor((r) => r.num === story);
assert.equal((await getTask(story)).description, "");
await agent({ action: "approve", run: draft.id });
assert.equal((await getTask(story)).description, "Revised story");
assert.ok((await call(path)).tasks.some((t) => t.parent === story));
await call(`${path}/planning`, {
  type: "plan",
  name: "Sprint",
  goal: "Test",
  capacity: 10,
  starts: "2026-12-30",
  ends: "2027-01-08",
});
const sprint = (await call(path)).sprints[0].id;
const planning = await agent({ action: "plan", agent: mira.id, sprint });
const proposal = await waitFor((r) => r.id === planning.id);
const planView = await call(`${path}?view=planning`);
assert.deepEqual(
  planView.runs.find((run) => run.id === proposal.id).output,
  proposal.output,
);
const candidate = proposal.output.items[0].num;
assert.equal((await getTask(candidate)).sprint, null);
await agent({ action: "approve", run: planning.id, selection: [999999] }, 409);
await agent({ action: "approve", run: planning.id, selection: [candidate] });
assert.equal((await getTask(proposal.output.items[1].num)).sprint, null);
assert.equal((await getTask(candidate)).sprint, sprint);
const { token } = await agent({
  action: "token",
  agent: bot.id,
  revoke: false,
});
assert.equal((await work(token)).tasks.length, 0);
const usage = (await call(`${path}?view=agents`)).tokenUsage.find(
  (a) => a.id === bot.id,
);
assert.ok(Date.parse(usage.token_expires) > Date.now());
assert.ok(usage.token_last_used);
const ext = await card({ title: "External", labels: "agent-ready" });
const claim = {
  action: "claim",
  num: ext,
  version: 1,
  request: crypto.randomUUID(),
};
// Retrying a claim while the first request is in flight must create one run.
const [r, retry] = await Promise.all([work(token, claim), work(token, claim)]);
assert.deepEqual(retry, r);
await work(
  token,
  { ...claim, request: crypto.randomUUID(), version: r.version },
  409,
);
assert.equal((await work(token)).tasks.find((t) => t.num === ext).run, r.id);
await work(token, { ...claim, version: 2 }, 409);
assert.equal(
  (await call(path)).runs.filter((run) => run.num === ext).length,
  1,
);
await agent({
  action: "save",
  profile: { ...personas[0], name: "Second", mode: "External", enabled: true },
});
const second = (await call(path)).agents.find((a) => a.name === "Second");
const { token: other } = await agent({
  action: "token",
  agent: second.id,
  revoke: false,
});
assert.equal((await work(other)).tasks.length, 0);
const race = await card({ title: "Concurrent pickup", labels: "agent-ready" });
const responses = await Promise.all(
  [token, other].map((credential) =>
    fetch(`${origin}/api/v1/agent/work`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${credential}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        ...claim,
        num: race,
        request: crypto.randomUUID(),
      }),
    }),
  ),
);
assert.deepEqual(responses.map((res) => res.status).sort(), [200, 409]);
const winner = responses.findIndex((res) => res.ok);
const won = await responses[winner].json();
assert.equal((await getTask(race)).assignee, [bot.id, second.id][winner]);
const progress = {
  action: "progress",
  run: won.id,
  request: crypto.randomUUID(),
  text: "Testing",
};
await work([token, other][1 - winner], progress, 403);
await call(path, {
  type: "edit",
  num: race,
  version: won.version,
  fields: { title: "Human revision" },
});
await work([token, other][winner], progress, 403);
assert.equal((await getTask(race)).title, "Human revision");
assert.deepEqual(await work(token, claim), r);
await work(token, { ...claim, request: crypto.randomUUID() }, 409);
await work(
  token,
  { action: "complete", run: r.id, request: crypto.randomUUID() },
  400,
);
await work(token, {
  action: "progress",
  run: r.id,
  request: crypto.randomUUID(),
  text: "Running",
});
await work(token, {
  action: "submit",
  run: r.id,
  request: crypto.randomUUID(),
  output: { summary: "Ready for review" },
});
assert.equal((await getTask(ext)).status, "Review");
for (const kind of ["move", "assign"]) {
  const num = await card({ title: kind, labels: "agent-ready" });
  const run = await work(token, {
    ...claim,
    num,
    request: crypto.randomUUID(),
  });
  const item = { num, version: run.version };
  if (kind === "move")
    await call(path, { type: "move", ...item, status: "Ready", before: null });
  else
    await call(`${path}/planning`, {
      type: "assign",
      to: sprint,
      items: [item],
    });
  assert.equal(
    (await call(path)).runs.find((v) => v.id === run.id).state,
    "failed",
  );
}
await agent({ action: "token", agent: bot.id, revoke: true });
await work(token, undefined, 401);
await agent({ action: "pause", paused: true });
await agent({ action: "plan", agent: mira.id, sprint }, 409);
await agent({ action: "pause", paused: false });
const slow = await card({ title: "Slow", assignee: ada.id });
const working = await waitFor((r) => r.num === slow, "working");
const observer = postgres({ max: 1 });
try {
  const seen = new Set();
  const subscription = await observer.listen("filo_abort", (id) =>
    seen.add(id),
  );
  await agent({ action: "cancel", run: working.id });
  const pausedTask = await card({ title: "Slow", assignee: ada.id });
  const pausedRun = await waitFor((r) => r.num === pausedTask, "working");
  await agent({ action: "pause", paused: true });
  await waitFor((r) => r.id === pausedRun.id, "cancelled");
  await agent({ action: "pause", paused: false });
  for (let i = 0; i < 30 && !seen.has(pausedRun.id); i++) await sleep(50);
  assert.ok(seen.has(working.id) && seen.has(pausedRun.id));
  await subscription.unlisten();
} finally {
  await observer.end();
}
await waitFor((r) => r.num === slow, "cancelled");
const outdated = await card({ title: "Slow", assignee: ada.id });
const inFlight = await waitFor((r) => r.num === outdated, "working");
await call(path, {
  type: "edit",
  num: outdated,
  version: inFlight.version,
  fields: { title: "Changed by human" },
});
await waitFor((r) => r.num === outdated, "failed");
assert.equal((await getTask(outdated)).title, "Changed by human");
const blocked = await card({ title: "Missing field", labels: "agent-ready" });
const beforeQueue = await call(path);
const requiredId = crypto.randomUUID();
const memberField = {
  id: crypto.randomUUID(),
  name: "Reviewer",
  kind: "Member",
  required: false,
  archived: false,
  options: "",
};
const field = {
  id: requiredId,
  name: "Required",
  kind: "Text",
  required: true,
  archived: false,
  options: "",
};
await call(`${path}/settings`, {
  revision: beforeQueue.revision,
  settings: { ...beforeQueue.settings, fields: [field, memberField] },
});
await agent({
  action: "save",
  profile: { ...ada, trigger_mode: "Ready queue" },
});
const roster = projectSnapshot.parse(await call(`${path}?view=board`));
const viewer = roster.fieldPeople.find(
  (person) => !roster.people.some((p) => p.id === person.id),
);
assert.ok(viewer);
const customTask = await card({
  title: "Reviewer",
  extras: { [requiredId]: "present", [memberField.id]: viewer.id },
});
assert.equal((await getTask(customTask)).extras[memberField.id], viewer.id);
await call(
  path,
  {
    type: "edit",
    num: customTask,
    version: 1,
    fields: { assignee: viewer.id },
  },
  400,
);
const auto = await card({
  title: "Eligible",
  extras: { [requiredId]: "present" },
  labels: "UX, agent-ready",
});
const picked = await waitFor((r) => r.num === auto);
assert.equal((await getTask(auto)).assignee, ada.id);
await agent({ action: "reject", run: picked.id });
assert.equal((await getTask(blocked)).assignee, null);
await agent({ action: "save", profile: ada }, 409);
await agent({
  action: "save",
  profile: { ...ada, revision: ada.revision + 1 },
});
const afterQueue = await call(path);
await call(`${path}/settings`, {
  revision: afterQueue.revision,
  settings: {
    ...afterQueue.settings,
    fields: [{ ...field, required: false }, memberField],
  },
});
await agent({
  action: "configure",
  settings: { ...settings, revision: 2, model: "offline" },
});
const failed = await card({ title: "Retry", assignee: ada.id });
const failure = await waitFor((r) => r.num === failed, "failed");
assert.match(failure.error, /503/);
assert.equal((await getTask(failed)).title, "Retry");
await agent({
  action: "configure",
  settings: { ...settings, revision: 3, key: "", removeKey: true },
});
assert.equal((await call(path)).provider.has_key, false);
if (!process.env.FILO_TEST_ENDPOINT && process.argv[2]) {
  assert.match(process.env.PGDATABASE, /^test_\d+$/);
  await agent({ action: "configure", settings: { ...settings, revision: 4 } });
  const started = once(server, "probe", { signal: AbortSignal.timeout(10000) });
  const num = await card({ title: "Shutdown probe", assignee: ada.id });
  await started;
  assert.match(process.argv[2], /^[1-9]\d*$/);
  process.kill(Number(process.argv[2]), "SIGTERM");
  const db = postgres();
  try {
    for (let i = 0; i < 60; i++) {
      const [run] =
        await db`select state,lease,attempts from runs where project=${id} and num=${num}`;
      if (run.state === "queued" || i === 59) {
        assert.equal(run.state, "queued");
        assert.equal(run.lease, null);
        assert.equal(run.attempts, 0);
        console.log("Shutdown requeue passed");
        break;
      }
      await sleep(100);
    }
  } finally {
    await db.end();
  }
}
if (process.env.FILO_TEST_ENDPOINT !== settings.endpoint) server.close();
console.log("Agent tests passed");

// Opt in only on the disposable smoke database. Use a fresh project so no
// unrelated task or discussion can enter a provider prompt.
if (process.env.FILO_TEST_ENDPOINT) {
  const live = await call("projects", {
    name: "Synthetic provider check",
    code: "SYN",
  });
  const base = `projects/${live.id}`;
  const configure = (body) => call(`${base}/agents`, body);
  await configure({
    action: "configure",
    settings: {
      ...settings,
      endpoint: process.env.FILO_TEST_ENDPOINT,
      model: process.env.FILO_TEST_MODEL,
      key: process.env.FILO_TEST_KEY || "",
      timeout: 120,
    },
  });
  await configure({
    action: "save",
    profile: { ...personas[0], enabled: true },
  });
  const assignee = (await call(base)).agents[0].id;
  const { num } = await call(base, {
    type: "create",
    fields: {
      title: "Redeem a single-use invitation",
      description:
        "A valid invitation lets a new user join once. Expired and already redeemed invitations must be refused.",
      assignee,
    },
  });
  const deadline = Date.now() + 135000;
  while (true) {
    const snapshot = await call(base);
    const run = snapshot.runs.find((r) => r.num === num);
    if (run?.state === "review") {
      assert.equal(snapshot.tasks.find((t) => t.num === num).status, "Review");
      assert.ok(run.output.scenarios.length);
      console.log(
        "Synthetic BDD sample for human review",
        JSON.stringify(run.output.scenarios),
      );
      if (process.env.FILO_TEST_ENDPOINT === settings.endpoint) server.close();
      break;
    }
    if (run?.state === "failed" || Date.now() > deadline)
      throw Error(run?.error || "Model check timed out");
    await sleep(2000);
  }
}
