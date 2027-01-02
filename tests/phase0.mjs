import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { validateValues } from "../apps/server/customize.ts";
import { boardPage, fixture, serveAsset } from "./fixture.mjs";

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});
const field = {
  id: crypto.randomUUID(),
  name: "Estimate",
  kind: "Number",
  required: false,
  archived: false,
  options: "",
};
async function board(t, data, session = fixture().session) {
  const page = await boardPage(browser, data, session, {
    width: 1366,
    height: 850,
  });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.goto("http://filo.test");
  await page.locator(".details").first().waitFor();
  return page;
}
test("numeric custom fields survive an unrelated edit", async (t) => {
  const { data } = fixture();
  data.tasks[0].extras = { [field.id]: "0x10" };
  data.settings.fields.push(field);
  const page = await board(t, data);
  await page.locator(".details").click();
  await page.locator("dialog input[name=title]").fill("Updated");
  const post = page.waitForRequest((r) => r.method() === "POST");
  await page
    .locator("dialog form")
    .first()
    .locator("button[type=submit]")
    .click();
  const changes = (await post).postDataJSON().fields;
  assert.deepEqual(changes, { title: "Updated" });
  const saved = await validateValues(
    null,
    "A",
    data.settings,
    changes.extras ?? {},
    data.tasks[0].extras,
  );
  assert.equal(Number(saved[field.id]), 16);
});
test("quick create reveals required fields introduced during editing", async (t) => {
  const { data } = fixture();
  const page = await board(t, data);
  await page.locator("#quick-create").click();
  await page.locator("dialog input[name=title]").fill("Draft");
  data.settings.fields.push({ ...field, required: true });
  data.revision++;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const input = page.locator(`dialog input[name="${field.id}"]`);
  await input.waitFor({ state: "attached" });
  assert.ok(await input.isVisible());
  assert.ok(await input.evaluate((el) => el === document.activeElement));
  assert.equal(
    await page.locator("dialog input[name=title]").inputValue(),
    "Draft",
  );
});
test("archived backlog rows never display rank zero", async (t) => {
  const { data } = fixture();
  data.tasks.push({
    ...data.tasks[0],
    num: 2,
    archived: true,
    status: "Backlog",
    title: "Archived task",
  });
  const page = await board(t, data);
  await page
    .locator("aside nav")
    .getByRole("button", { name: "Backlog", exact: true })
    .click();
  await page.locator(".page-header button[aria-pressed]").click();
  const row = await page.locator(".taskrow").innerText();
  assert.match(row, /Archived task/);
  assert.doesNotMatch(row, /#0($|[^0-9])/);
});
test("Italian activity preserves user comments verbatim", async (t) => {
  const { data } = fixture();
  const body = "created this task";
  data.activity.push({
    num: 1,
    id: 1,
    name: "Sam",
    body,
    kind: "comment",
    created: "2026-01-01T10:00:00Z",
  });
  const page = await board(t, data);
  await page.locator("aside .languageOption").filter({ hasText: "IT" }).click();
  await page.locator("html[lang=it]").waitFor();
  await page.locator(".details").click();
  assert.equal(await page.locator(".event > div").innerText(), body);
});
test("Compose initializes the configured database", () => {
  const config = JSON.parse(
    execFileSync(
      "docker",
      ["compose", "-f", "compose.yaml", "config", "--format", "json"],
      {
        env: {
          ...process.env,
          COMPOSE_DISABLE_ENV_FILE: "1",
          PGDATABASE: "filo_sample",
          DB_PASSWORD: "placeholder",
          APP_DB_PASSWORD: "placeholder",
        },
      },
    ),
  );
  assert.equal(config.services.db.environment.POSTGRES_DB, "filo_sample");
});

test("failed sign out is visible on the board", async (t) => {
  const page = await board(t, fixture().data);
  await page.route("**/auth/logout", (r) =>
    r.fulfill({ status: 503, json: { message: "Logout unavailable" } }),
  );
  await page.locator(".userChip").click();
  await page.getByText("Sign out", { exact: true }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Logout unavailable" })
    .waitFor();
});
test("board remains usable without browser storage", async (t) => {
  const page = await board(t, fixture().data);
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      });
  });
  await page.reload();
  await page.locator(".details").waitFor();
  await page.locator("aside .theme").click();
  await page.locator(".projectPicker select").selectOption("B");
  await page.getByRole("heading", { name: "Project B" }).waitFor();
});

test("remote settings preserve task and WIP drafts until explicit reset", async (t) => {
  const { data } = fixture();
  const page = await board(t, data);
  const focus = () =>
    page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.locator(".details").click();
  const title = page.locator("dialog input[name=title]");
  await title.fill("Local change");
  data.revision++;
  await focus();
  const reset = page.getByText("Reset draft", { exact: true });
  await reset.waitFor();
  assert.equal(await title.inputValue(), "Local change");
  assert.ok(await title.isDisabled());
  await reset.click();
  await page
    .locator(".confirmDialog")
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  assert.equal(await title.inputValue(), "Initial");
  await page.keyboard.press("Escape");
  await page
    .locator("aside nav")
    .getByRole("button", { name: "Planning", exact: true })
    .click();
  await page.getByText("WIP limits", { exact: true }).click();
  const limit = page.locator("input[name=doing]");
  await limit.fill("7");
  data.doing = 4;
  data.revision++;
  await focus();
  await reset.waitFor();
  assert.equal(await limit.inputValue(), "7");
  assert.ok(await page.getByText("Save limits").isDisabled());
  await reset.click();
  assert.equal(await limit.inputValue(), "4");
});
test("retry after a committed create only repeats the read", async (t) => {
  const page = await board(t, fixture().data);
  let writes = 0,
    failed = false;
  await page.route("**/projects/A*", (r) => {
    if (r.request().method() === "POST") {
      writes++;
      failed = true;
      return r.fulfill({ json: { num: 2 } });
    }
    if (failed)
      return r.fulfill({ status: 503, json: { message: "Unavailable" } });
    return r.fallback();
  });
  await page.locator("#create-task").click();
  await page.locator("dialog input[name=title]").fill("Saved");
  await page.locator("dialog button[type=submit]").click();
  const retry = page.getByText("Retry refresh");
  await retry.waitFor();
  assert.match(await page.getByRole("alert").innerText(), /Saved/);
  failed = false;
  await retry.click();
  await retry.waitFor({ state: "detached" });
  assert.equal(writes, 1);
});
test("logout refreshes another tab sharing the session", async (t) => {
  const context = await browser.newContext({ locale: "en-US" });
  t.after(() => context.close());
  await context.addInitScript(() => localStorage.setItem("language", "en"));
  const page = await context.newPage();
  const other = await context.newPage();
  other.setDefaultTimeout(5000);
  let signedIn = true;
  const { data, session } = fixture();
  await context.routeWebSocket("**/*", () => {});
  await context.route("**/*", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/" || path.startsWith("/assets/")) return serveAsset(r, path);
    if (path.endsWith("/logout")) {
      signedIn = false;
      return r.fulfill({ json: {} });
    }
    return r.fulfill({
      json: path.endsWith("/session")
        ? signedIn
          ? session
          : { setup: false }
        : data,
    });
  });
  await page.goto("http://filo.test");
  await page.locator(".details").waitFor();
  await other.goto("http://filo.test");
  await other.locator(".details").waitFor();
  await page.locator(".userChip").click();
  await page.getByText("Sign out", { exact: true }).click();
  await other.locator("input[name=password]").waitFor();
});

test("project access actions require confirmation and refresh the list", async (t) => {
  const page = await board(t, fixture().data);
  const id = crypto.randomUUID();
  const member = { id, name: "Sam", email: "sam@example.org", role: "Member" };
  const invite = {
    id: crypto.randomUUID(),
    role: "Viewer",
    expires: "2030-01-01T10:00:00Z",
  };
  const data = { members: [member], invites: [invite] };
  const changes = [];
  await page.route("**/projects/A/access", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: data });
    const change = r.request().postDataJSON();
    changes.push(change);
    if (change.action === "revoke") data.invites = [];
    else if (change.role === null) data.members = [];
    else member.role = change.role;
    return r.fulfill({ json: { ok: true } });
  });
  await page
    .getByRole("button", { name: "Manage workspace", exact: true })
    .click();
  const role = page.getByLabel("Project role for sam@example.org");
  await role.selectOption("Lead");
  await page
    .locator(".confirmDialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  assert.equal(await role.inputValue(), "Member");
  await role.selectOption("Viewer");
  await page
    .locator(".confirmDialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await page.waitForFunction(
    () =>
      document.querySelector('select[aria-label*="sam@example.org"]')?.value ===
      "Viewer",
    null,
    { timeout: 5000 },
  );
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page
    .locator(".confirmDialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await page.getByText("None", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Revoke", exact: true }).click();
  await page
    .locator(".confirmDialog")
    .getByRole("button", { name: "Revoke", exact: true })
    .click();
  await page.getByText("None", { exact: true }).nth(1).waitFor();
  assert.deepEqual(changes, [
    { action: "member", previous: "Member", id, role: "Viewer" },
    { action: "member", previous: "Viewer", id, role: null },
    { action: "revoke", id: invite.id },
  ]);
});

test("planning loads history only on expansion and pages through older updates", async (t) => {
  const { data } = fixture();
  data.sprints = [
    {
      id: 7,
      name: "Week",
      goal: "Launch",
      starts: "2026-01-01",
      ends: "2026-01-07",
      capacity: 5,
      state: "closed",
      committed: 4,
      delivered: 4,
      latestBurn: 101,
    },
  ];
  const page = await board(t, data);
  const cursors = [];
  await page.route("**/projects/A/burn?*", (r) => {
    const before = new URL(r.request().url()).searchParams.get("before");
    cursors.push(before);
    return r.fulfill({
      json: {
        entries: [
          {
            id: before ? 1 : 101,
            recorded: "2026-01-01T10:00:00Z",
            remaining: before ? 4 : 0,
          },
        ],
        before: before ? undefined : 2,
      },
    });
  });
  await page
    .locator("aside nav")
    .getByRole("button", { name: "Planning", exact: true })
    .click();
  const summary = page.getByText("Burndown history", { exact: true });
  await summary.waitFor();
  assert.deepEqual(cursors, []);
  await summary.click();
  await page.getByText("Earlier updates").click();
  await page.getByText("Later updates").click();
  await page.getByText("Earlier updates").waitFor();
  assert.deepEqual(cursors, [null, "2", null]);
});

test("keyboard users can clear search and open a deadline in place", async (t) => {
  const { data, session } = fixture();
  session.user.id = crypto.randomUUID();
  Object.assign(data.tasks[0], {
    assignee: session.user.id,
    due: "2031-02-11",
  });
  const page = await board(t, data, session);
  await page.keyboard.press("Alt+Slash");
  const search = page.locator(".task-search input");
  assert.ok(await search.evaluate((el) => el === document.activeElement));
  await search.fill("Initial");
  await page.getByRole("button", { name: "Open FIL-1", exact: true }).click();
  await page.locator("dialog input[name=title]").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Clear search" }).click();
  assert.equal(await search.inputValue(), "");
  assert.ok(await search.evaluate((el) => el === document.activeElement));
  await page
    .locator("aside nav")
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  const deadline = page.locator(".deadline-title");
  await deadline.press("Enter");
  assert.equal(
    await page.locator("dialog input[name=title]").inputValue(),
    "Initial",
  );
  await page.keyboard.press("Escape");
  await page.locator(".deadline-title:focus").waitFor();
});
test("invitation scope and manual copy fallback", async (t) => {
  const page = await board(t, fixture().data);
  await page.route("**/invites", (route) =>
    route.fulfill({ json: { link: "https://filo.test/invite/example" } }),
  );
  await page
    .getByRole("button", { name: "Manage workspace", exact: true })
    .click();
  const role = page.getByLabel("Access role", { exact: true });
  await role.selectOption("Admin");
  const warning = page.getByText(/Admins can manage every project/);
  await warning.waitFor();
  await role.selectOption("Viewer");
  assert.equal(await warning.count(), 0);
  await page.getByRole("button", { name: "Create link" }).click();
  await page.getByRole("button", { name: "Copy link" }).click();
  await page.getByText(/copy it manually/).waitFor();
  assert.equal(
    await page.evaluate(() => window.getSelection().toString()),
    "https://filo.test/invite/example",
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value) => {
          window.copiedLink = value;
        },
      },
    }),
  );
  await page.getByRole("button", { name: "Copy link" }).press("Enter");
  await page.getByText("Link copied", { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => window.copiedLink),
    "https://filo.test/invite/example",
  );
  await role.selectOption("Member");
  assert.equal(await page.getByText("Link copied").count(), 0);
});

test("session actions describe the device, support older sessions and refresh after revocation", async (t) => {
  const page = await board(t, fixture().data);
  const expires = "2027-01-08T11:00:00Z";
  const current = {
    id: crypto.randomUUID(),
    current: true,
    device: "Safari · macOS",
    signedInAt: "2027-01-01T11:00:00Z",
    expires,
  };
  const other = { id: crypto.randomUUID(), current: false, expires };
  let command;
  await page.route("**/sessions", (route) => {
    if (route.request().method() === "POST") {
      command = route.request().postDataJSON();
      return route.fulfill({ json: { logout: false } });
    }
    return route.fulfill({ json: command ? [current] : [current, other] });
  });
  await page.locator(".userChip").click();
  await page.getByText("Profile and security", { exact: true }).click();
  await page.getByText("Sessions and password", { exact: true }).click();
  const controls = page.locator("button[aria-describedby^=session-info]");
  await controls.first().waitFor();
  assert.equal(await controls.count(), 2);
  assert.match(await page.locator("#session-info-0").innerText(), /Signed in/);
  assert.doesNotMatch(
    await page.locator("#session-info-1").innerText(),
    /Signed in|Invalid Date/,
  );
  const ax = await page.context().newCDPSession(page);
  const { nodes } = await ax.send("Accessibility.getFullAXTree");
  assert.ok(
    nodes.some(
      (n) =>
        n.role.value === "button" &&
        n.name?.value === "Sign out" &&
        /This session.*Safari · macOS.*Signed in/.test(n.description?.value),
    ),
  );
  await ax.detach();
  await controls.nth(1).press("Enter");
  await controls.nth(1).waitFor({ state: "detached" });
  assert.deepEqual(command, { action: "revoke", id: other.id });
  await page.locator("aside .languageOption").filter({ hasText: "IT" }).click();
  await page.getByText(/Accesso effettuato il/).waitFor();
  await page.setViewportSize({ width: 320, height: 800 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
});

test("lost creation response reuses the key only until success", async (t) => {
  const page = await board(t, fixture().data);
  const keys = [];
  await page.route("**/projects/A", (route) => {
    const request = route.request();
    keys.push(request.headers()["idempotency-key"]);
    if (keys.length === 1) return route.abort("failed");
    return route.fulfill({ json: { num: 2 } });
  });
  const open = async () => {
    await page.locator("#create-task").click();
    await page.locator("dialog input[name=title]").fill("Retry me");
  };
  const save = page.locator("dialog button[type=submit]");
  await open();
  await save.click();
  await page.locator("dialog [role=alert]").waitFor();
  await save.click();
  await save.waitFor({ state: "detached" });
  await open();
  await save.click();
  await save.waitFor({ state: "detached" });
  assert.equal(keys.length, 3);
  assert.match(keys[0], /^[a-f0-9-]{36}$/);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
});

test("focus refresh keeps the current project and draft when membership grows", async (t) => {
  const { session, data } = fixture();
  const page = await board(t, data, session);
  await page.locator(".details").click();
  const title = page.locator("dialog input[name=title]");
  await title.fill("Unsent draft");
  session.projects.unshift({ id: "C", name: "Additional", role: "Viewer" });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page
    .locator('select[aria-label="Current project"] option[value=C]')
    .waitFor({ state: "attached" });
  assert.equal(await page.getByLabel("Current project").inputValue(), "A");
  assert.equal(await title.inputValue(), "Unsent draft");
});
test("clean settings adopt remote updates and dirty settings retain the local draft", async (t) => {
  const { data } = fixture();
  const page = await board(t, data);
  await page.getByRole("button", { name: "Customize", exact: true }).click();
  const input = page.locator(".custom [aria-label=Name]").first();
  await input.waitFor();
  async function update(name) {
    data.settings.columns[0].name = name;
    data.revision++;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  }
  await update("Remote");
  await page.waitForFunction(
    () =>
      document.querySelector(".custom [aria-label=Name]").value === "Remote",
  );
  await input.fill("Local");
  await update("Newer");
  await page.locator(".custom [role=alert]").waitFor();
  assert.equal(await input.inputValue(), "Local");
});

test("failed startup can retry without reloading the document", async (t) => {
  const { session, data } = fixture();
  const page = await boardPage(browser, data, session, {
    width: 1200,
    height: 800,
  });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.route(
    "**/session",
    (route) =>
      route.fulfill({
        status: 503,
        json: { message: "Session temporarily unavailable" },
      }),
    { times: 1 },
  );
  await page.goto("http://filo.test");
  assert.equal(
    await page.getByRole("alert").innerText(),
    "Session temporarily unavailable",
  );
  const origin = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole("button", { name: "Retry refresh" }).click();
  await page.locator(".details").first().waitFor();
  assert.equal(await page.evaluate(() => performance.timeOrigin), origin);
});

test("profile actions support keyboard entry, focus restoration and outside dismissal", async (t) => {
  const page = await board(t, fixture().data);
  const trigger = page.locator(".userChip");
  await trigger.press("Enter");
  await page.waitForSelector("#profile-options button:first-child:focus");
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").innerText(), "Sign out");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".userChip:focus");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await trigger.click();
  await page.locator("h1").click();
  await page.locator("#profile-options").waitFor({ state: "detached" });
});

test("commenters can read and comment but cannot edit tasks", async (t) => {
  const { session, data } = fixture();
  session.user.role = "Member";
  session.projects[0].role = "Commenter";
  const page = await board(t, data, session);
  const nav = (name) =>
    page.locator("aside nav").getByRole("button", { name, exact: true });
  assert.equal(await nav("Customize").count(), 0);
  assert.equal(await nav("Manage workspace").count(), 0);
  assert.equal(await page.getByText("New task", { exact: true }).count(), 0);
  await page.locator(".details").click();
  assert.ok(await page.locator("dialog input[name=title]").isDisabled());
  assert.equal(
    await page
      .locator("dialog")
      .getByRole("button", { name: "Save changes", exact: true })
      .count(),
    0,
  );
  const comment = page.locator("dialog textarea[name=text]");
  assert.equal(await comment.isDisabled(), false);
  await comment.fill("Looks good");
  const post = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().includes("/api/v1/projects/A"),
  );
  await page
    .locator("dialog")
    .getByRole("button", { name: "Comment", exact: true })
    .click();
  assert.deepEqual((await post).postDataJSON(), {
    type: "comment",
    num: 1,
    text: "Looks good",
  });
  await page.waitForFunction(
    () => document.querySelector("dialog textarea[name=text]")?.value === "",
  );
});

test("project managers can customize and manage their project without creating workspace projects", async (t) => {
  const { session, data } = fixture();
  session.user.role = "Member";
  session.projects[0].role = "Manager";
  const page = await board(t, data, session);
  const nav = (name) =>
    page.locator("aside nav").getByRole("button", { name, exact: true });
  assert.equal(await nav("Customize").count(), 1);
  assert.equal(await nav("Manage workspace").count(), 1);
  assert.equal(await page.getByText("New task", { exact: true }).count(), 1);
  await page.locator(".details").click();
  assert.equal(
    await page.locator("dialog input[name=title]").isDisabled(),
    false,
  );
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  await nav("Customize").click();
  await page.locator(".custom").waitFor();
  await nav("Manage workspace").click();
  await page.getByText("Add an existing teammate", { exact: true }).waitFor();
  assert.equal(await page.getByText("New project", { exact: true }).count(), 0);
  const accessRole = page.getByLabel("Access role", { exact: true });
  assert.equal(await accessRole.locator('option[value="Admin"]').count(), 0);
  assert.equal(await accessRole.locator('option[value="Manager"]').count(), 1);
  assert.equal(
    await accessRole.locator('option[value="Commenter"]').count(),
    1,
  );
  assert.match(await accessRole.innerText(), /Project manager/);
  assert.match(await accessRole.innerText(), /Commenter/);
});
