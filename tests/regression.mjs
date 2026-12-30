import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { defaults } from "../packages/contracts/config.ts";

const b = await chromium.launch();
try {
  const ctx = await b.newContext();
  ctx.setDefaultTimeout(10000);
  await ctx.routeWebSocket("**/*", (_ws) => {});
  const session = {
    org: "Demo",
    user: { id: "u", role: "Owner", name: "Maria", email: "m@example.org" },
    projects: ["A", "B"].map((id) => ({
      id,
      name: `Project ${id}`,
      role: "Lead",
    })),
  };
  const data = {
    revision: 0,
    admin: true,
    paused: false,
    doing: 0,
    review: 0,
    settings: defaults(),
    people: [],
    tasks: [
      {
        num: 1,
        version: 1,
        complete: false,
        sprint: null,
        assignee: null,
        due: null,
        title: "Initial",
        description: "",
        status: "Ready",
        priority: "Low",
        labels: "",
        archived: false,
        extras: {},
      },
    ],
    activity: [],
    runs: [
      {
        id: "r",
        agent: "a",
        num: 1,
        version: 1,
        state: "review",
        sprint: null,
        created: new Date(0).toISOString(),
        requested_by: "Maria",
        reviewed_by: null,
        attempts: 1,
        error: null,
        tokens: null,
        output: null,
      },
    ],
    agents: [],
    sprints: [],
    installed: [],
    code: "FIL",
    burn: [],
    flow: { throughput: 0, hours: null },
  };
  let failDetails = true;
  await ctx.route("**/*", (route) => {
    const r = route.request(),
      u = new URL(r.url()),
      p = u.pathname;
    if (u.hostname !== "filo.test") return route.abort();
    if (p === "/" || p.startsWith("/assets/"))
      return route.fulfill({
        path: `apps/web/dist${p === "/" ? "/index.html" : p}`,
      });
    if (r.method() === "POST") {
      return route.fulfill({ json: { ok: true } });
    }
    if (u.search.includes("task=") && !failDetails)
      return route.fulfill({
        json: {
          ...data,
          runs: [
            {
              ...data.runs[0],
              output: {
                summary: "Proposal loaded",
                scenarios: [],
                subtasks: [],
              },
            },
          ],
        },
      });
    if (u.search.includes("task="))
      return route.fulfill({
        status: 503,
        json: { message: "Detail unavailable" },
      });
    return route.fulfill({ json: p.endsWith("session") ? session : data });
  });
  const a = await ctx.newPage(),
    q = await ctx.newPage();
  for (const x of [a, q]) {
    await x.goto("http://filo.test");
    await x.locator(".details").waitFor();
  }
  await a.locator(".details").click();
  await a.getByText("Detail unavailable").waitFor();
  const enabled = await a.getByText("Accept work", { exact: true }).isEnabled();
  await test("BUG-02 failed details prevent approval", () =>
    assert.equal(enabled, false));
  failDetails = false;
  await a.getByText("Retry refresh").click();
  await a.getByText("Proposal loaded").waitFor();
  assert.ok(await a.getByText("Accept work", { exact: true }).isEnabled());
  assert.equal(await a.getByText("Detail unavailable").count(), 0);
  failDetails = true;
  await a.getByRole("button", { name: "Close", exact: true }).click();
  await q.getByLabel("Current project").selectOption("B");
  await q.getByRole("heading", { name: "Project B" }).waitFor();
  await a.getByLabel("Toggle theme").click();
  assert.equal(await a.locator("h1").innerText(), "Project A");
  await a.reload();
  await a.getByRole("heading", { name: "Project A" }).waitFor();
  await a.locator(".details").click();
  await a.locator("[name=title]").fill("Changed");
  const pending = a.waitForRequest((r) => r.method() === "POST");
  await a.getByText("Save changes").click();
  const request = await pending;
  await a.getByText(/Saved. Displayed data/).waitFor();
  await a.getByText("Retry refresh").click();
  await a.getByText("Retry refresh").waitFor({ state: "detached" });
  assert.equal(request.postDataJSON().fields.title, "Changed");
  const target = new URL(request.url()).pathname;
  await test("BUG-01 edit stays in original project", () =>
    assert.equal(target, "/api/v1/projects/A"));

  failDetails = false;
  const nav = (name) =>
    a.locator("aside").getByRole("button", { name, exact: true });
  await test("Filters survive navigation and stay in their project without reloading", async () => {
    const origin = await a.evaluate(() => performance.timeOrigin);
    const search = a.getByLabel("Search tasks");
    await search.fill("missing");
    await a.getByText("No tasks match these filters.").waitFor();
    await nav("List").click();
    await a.locator(".tasklist").waitFor();
    assert.equal(await search.inputValue(), "");
    await nav("Board").click();
    await a.getByText("No tasks match these filters.").waitFor();
    await a.getByLabel("Current project").selectOption("B");
    await a.locator(".details").waitFor();
    assert.equal(await search.inputValue(), "");
    await a.getByLabel("Current project").selectOption("A");
    await a.getByText("Clear filters").click();
    await a.locator(".details").waitFor();
    assert.equal(await a.evaluate(() => performance.timeOrigin), origin);
  });
  await test("Escape preserves drafts on cancel and restores focus on discard", async () => {
    const card = a.locator(".details");
    await card.press("Enter");
    await a.locator("[name=title]").fill("Draft");
    a.once("dialog", (d) => d.dismiss());
    await a.keyboard.press("Escape");
    assert.equal(await a.locator("[name=title]").inputValue(), "Draft");
    a.once("dialog", (d) => d.accept());
    await a.keyboard.press("Escape");
    await a.locator("dialog").waitFor({ state: "detached" });
    assert.ok(await card.evaluate((el) => document.activeElement === el));
  });
  await test("Archiving ignores invalid form fields and only sends archive state", async () => {
    await a.locator(".details").click();
    await a.locator("[name=title]").fill("");
    const post = a.waitForRequest((r) => r.method() === "POST");
    a.once("dialog", (d) => d.accept());
    await a.locator("dialog").getByText("Archive", { exact: true }).click();
    assert.deepEqual((await post).postDataJSON().fields, { archived: true });
    await a.locator("dialog").waitFor({ state: "detached" });
  });

  await test("Customize protects unsaved settings on project and page switches", async () => {
    await nav("Customize").click();
    const name = a.locator(".custom [aria-label=Name]").first();
    await name.fill("Local edit");
    a.once("dialog", (d) => d.dismiss());
    await a.getByLabel("Current project").selectOption("B");
    assert.equal(await a.getByLabel("Current project").inputValue(), "A");
    assert.equal(await name.inputValue(), "Local edit");
    a.once("dialog", (d) => d.accept());
    await nav("Agents").click();
    await a.locator(".team").waitFor();
  });
  await test("Agent editor guards changes on Close", async () => {
    await a.getByText("New agent", { exact: true }).click();
    const name = a.locator("dialog [name=name]");
    await name.fill("Local agent");
    a.once("dialog", (d) => d.dismiss());
    await a.getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(await name.inputValue(), "Local agent");
    a.once("dialog", (d) => d.accept());
    await a.keyboard.press("Escape");
    await a.locator("dialog").waitFor({ state: "detached" });
    await nav("Board").click();
  });
  for (const role of ["Lead", "Member", "Viewer"]) {
    session.projects[0].role = role;
    await a.reload();
    for (const width of [1366, 390]) {
      await test(`${role} board and task controls at ${width}px`, async () => {
        await a.setViewportSize({ width, height: 844 });
        await a.locator(".details").waitFor();
        await a.getByLabel("Toggle theme").click();
        assert.equal(await nav("Customize").count(), Number(role === "Lead"));
        assert.equal(
          await a.getByText("New task", { exact: true }).count(),
          Number(role !== "Viewer"),
        );
        await a.locator(".details").click();
        assert.equal(
          await a.locator("[name=title]").isDisabled(),
          role === "Viewer",
        );
        assert.ok(
          await a.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await a.keyboard.press("Escape");
        await a.locator("dialog").waitFor({ state: "detached" });
      });
    }
  }
} finally {
  await b.close();
}
