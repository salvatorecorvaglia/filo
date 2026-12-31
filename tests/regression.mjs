import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { fixture, serveAsset } from "./fixture.mjs";

const b = await chromium.launch();
try {
  const ctx = await b.newContext();
  await ctx.addInitScript(() => localStorage.setItem("language", "en"));
  ctx.setDefaultTimeout(10000);
  await ctx.routeWebSocket("**/*", (_ws) => {});
  const { session, data } = fixture();
  let failDetails = true;
  await ctx.route("**/*", (route) => {
    const r = route.request(),
      u = new URL(r.url()),
      p = u.pathname;
    if (u.hostname !== "filo.test") return route.abort();
    if (p === "/" || p.startsWith("/assets/")) return serveAsset(route, p);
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
  await a.coverage.startJSCoverage({ resetOnNavigation: false });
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
  await test("Delayed search and archive requests do not announce empty results", async () => {
    const page = await ctx.newPage();
    try {
      await page.goto("http://filo.test");
      await page.locator(".details").waitFor();
      const search = page.getByLabel("Search tasks");
      for (const archive of [false, true]) {
        const pattern = (url) =>
          url.searchParams.has(archive ? "archives" : "descriptions");
        const gate = Promise.withResolvers();
        await page.route(pattern, async (route) => {
          await gate.promise;
          await route.fulfill({ json: data });
        });
        try {
          if (archive)
            await page
              .getByRole("button", { name: "Archive", exact: true })
              .click();
          else await search.fill("missing");
          await page
            .getByText(archive ? "Loading archived tasks…" : "Searching tasks…")
            .waitFor();
          assert.equal(
            await page.getByText(/No archived tasks|No tasks match/).count(),
            0,
          );
        } finally {
          gate.resolve();
        }
        await page
          .getByText(
            archive ? "No archived tasks." : "No tasks match these filters.",
          )
          .waitFor();
        await page.unroute(pattern);
        if (archive) await page.getByText("Clear filters").click();
        else await search.press("Escape");
        assert.equal(await search.inputValue(), "");
        assert.ok(await search.evaluate((el) => el === document.activeElement));
        await page.locator(".details").waitFor();
      }
    } finally {
      await page.close();
    }
  });
  await test("Cancelling save preserves the task and unsent comment", async () => {
    await a.locator(".details").click();
    await a.locator("[name=title]").fill("Local changes");
    const comment = a.locator("[name=text]");
    await comment.fill("Not posted");
    let prompt;
    a.once("dialog", async (d) => {
      prompt = d.message();
      await d.dismiss();
    });
    await a.getByText("Save changes").click();
    assert.match(prompt, /unsent comment/);
    assert.equal(await comment.inputValue(), "Not posted");
    assert.equal(await a.locator("[name=title]").inputValue(), "Local changes");
    a.once("dialog", (d) => d.accept());
    await a.keyboard.press("Escape");
    await a.locator("dialog").waitFor({ state: "detached" });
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
  await test("BUG-04 settings cannot change during a delayed save", async () => {
    await nav("Customize").click();
    const names = a.locator(".custom [aria-label=Name]");
    await names.first().fill("Updated");
    const count = await names.count();
    const pending = Promise.withResolvers();
    await a.route("**/projects/A/settings", (route) => pending.resolve(route), {
      times: 1,
    });
    await a.getByText("Save changes", { exact: true }).click();
    const route = await pending.promise;
    for (const name of ["Add stage", "Reset draft", "Save changes"])
      assert.ok(
        await a.getByRole("button", { name, exact: true }).isDisabled(),
      );
    data.settings = route.request().postDataJSON().settings;
    data.revision++;
    await route.fulfill({ json: { ok: true } });
    await a.locator(".custom fieldset:enabled").waitFor();
    assert.equal(await names.count(), count);
    assert.equal(await names.first().inputValue(), "Updated");
  });
  await test("invitation shows its grant and clears on navigation", async () => {
    await nav("Overview").click();
    const link = "http://filo.test/#invite=fixture";
    await a.route("**/invites", (route) => route.fulfill({ json: { link } }), {
      times: 1,
    });
    const role = a.getByLabel("Access role", { exact: true }).first();
    await role.selectOption("Admin");
    await role.locator("xpath=ancestor::form").locator("button").click();
    const result = a.locator("input[readonly]").first();
    await result.waitFor();
    assert.equal(await result.inputValue(), link);
    assert.match(await result.locator("..").innerText(), /Project A.*Admin/);
    await nav("Board").click();
    await nav("Overview").click();
    assert.equal(await result.count(), 0);
  });
  await test("BUG-05 delayed membership feedback stays in its project", async () => {
    await nav("Overview").click();
    const form = a
      .locator("form")
      .filter({ hasText: "Add an existing teammate" });
    const pending = Promise.withResolvers();
    await a.route("**/projects/A/members", (route) => pending.resolve(route), {
      times: 1,
    });
    await form.locator("[name=email]").fill("member@example.org");
    await form.getByText("Add to project").click();
    const route = await pending.promise;
    assert.ok(await form.locator("button").isDisabled());
    await a.getByLabel("Current project").selectOption("B");
    await a.getByRole("heading", { name: "Project B" }).waitFor();
    const done = a.waitForResponse("**/projects/A/members");
    await route.fulfill({ json: { ok: true } });
    await done;
    await nav("Overview").click();
    await form.waitFor();
    assert.equal(await form.getByText(/Added to/).count(), 0);
    await a.getByLabel("Current project").selectOption("A");
    await a.locator(".details").waitFor();
  });
  await test("List caps bulk assignment and displays one empty state", async () => {
    const original = data.tasks;
    data.tasks = Array.from({ length: 501 }, (_, i) => ({
      ...original[0],
      num: i + 1,
    }));
    try {
      await nav("List").click();
      const boxes = a.locator(".taskrow input[type=checkbox]");
      await boxes.last().waitFor();
      assert.equal(await boxes.count(), 501);
      await boxes.evaluateAll(async (inputs) => {
        for (const input of inputs.slice(0, 500)) {
          input.click();
          await Promise.resolve();
        }
      });
      await a.getByText("500 selected (limit reached)").waitFor();
      assert.ok(await boxes.last().isDisabled());
      await boxes.first().uncheck();
      assert.ok(await boxes.last().isEnabled());
      await a.getByText("Clear selection").click();
      assert.equal(await a.locator(".taskrow input:checked").count(), 0);
      await boxes.first().check();
      await a.getByLabel("Search tasks").fill("absent");
      await a.getByText("No matching tasks.").waitFor();
      assert.equal(
        await a.getByText("No tasks match these filters.").count(),
        0,
      );
      await a.getByText("Clear filters").click();
      await boxes.first().waitFor();
      assert.equal(await boxes.first().isChecked(), false);
    } finally {
      data.tasks = original;
    }
    await nav("Board").click();
  });
  await test("Run history pages forward and back without losing the roster", async () => {
    const cursor = "b8aa4140-5159-4051-929e-b4cead8ae514";
    await a.route("**/projects/A?view=agents*", (route) => {
      const older = new URL(route.request().url()).searchParams.get(
        "beforeRun",
      );
      return route.fulfill({
        json: {
          ...data,
          nextRun: older ? undefined : cursor,
          runs: older === cursor ? [] : data.runs,
        },
      });
    });
    await nav("Agents").click();
    await a.getByText("Older runs").click();
    await a.getByText("No runs found.").waitFor();
    await a.getByText("Newer runs").click();
    await a.getByText("Page 1", { exact: true }).waitFor();
    assert.equal(await a.locator(".run").count(), 1);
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
  // Combine ranges across reloads of the same production bundle.
  const bundles = new Map();
  for (const entry of await a.coverage.stopJSCoverage()) {
    if (!entry.url.startsWith("http://filo.test/assets/")) continue;
    const source = entry.text ?? entry.source;
    if (!source) continue;
    const used = bundles.get(entry.url) ?? new Uint8Array(source.length);
    const loaded = new Uint8Array(source.length);
    for (const fn of entry.functions)
      for (const range of fn.ranges)
        loaded.fill(
          range.count > 0 ? 1 : 0,
          range.startOffset,
          range.endOffset,
        );
    for (let i = 0; i < used.length; i++) used[i] |= loaded[i];
    bundles.set(entry.url, used);
  }
  assert.ok(
    bundles.size > 0,
    "Expected JavaScript coverage from the web build",
  );
  for (const [url, used] of bundles) {
    const percent = (100 * used.reduce((sum, n) => sum + n, 0)) / used.length;
    console.log(
      "Browser bundle coverage",
      new URL(url).pathname,
      `${percent.toFixed(1)}%`,
    );
  }
} finally {
  await b.close();
}
