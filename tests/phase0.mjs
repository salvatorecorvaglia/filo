import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { validateValues } from "../apps/server/customize.ts";
import { boardPage, fixture } from "./fixture.mjs";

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
async function board(t, data) {
  const page = await boardPage(browser, data, fixture().session, {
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
