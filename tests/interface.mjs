import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import { boardPage, fixture } from "./fixture.mjs";

const browser = await { chromium, firefox, webkit }[
  process.env.BROWSER ?? "chromium"
].launch();
try {
  const { session, data } = fixture();
  data.tasks[0].labels = "Design,Review";
  const p = await boardPage(browser, data, session, {
    width: 1366,
    height: 850,
  });
  const failures = [];
  p.on("pageerror", (error) => failures.push(error.message));
  p.setDefaultTimeout(4500);
  await p.addInitScript({
    path: fileURLToPath(import.meta.resolve("axe-core/axe.min.js")),
  });
  const nav = (name) =>
    p.locator("aside nav").getByRole("button", { name, exact: true }).click();
  async function scan(name) {
    await p.evaluate(() => document.fonts.ready);
    const issues = await p.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return result.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 2).map((n) => `${n.target} ${n.failureSummary}`),
      ]);
    });
    if (issues.length) {
      failures.push(name);
      console.log(name, JSON.stringify(issues));
    }
    for (const width of [320, 390, 761, 1366]) {
      await p.setViewportSize({ width, height: 850 });
      if (
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        )
      )
        failures.push(`${name} overflow ${width}`);
    }
  }
  await p.goto("http://filo.test");
  await p.locator(".details").waitFor();
  await p.locator(".sidebar-toggle").click();
  await p
    .locator("aside nav")
    .getByRole("button", { name: "Board", exact: true })
    .waitFor();
  await scan("compact");
  await p.setViewportSize({ width: 1250, height: 755 });
  await p.locator(".sidebar-toggle").click();
  assert.equal(await p.locator(".shell").getAttribute("data-compact"), "false");
  assert.ok(
    await p
      .locator(".lanes")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await p.keyboard.press("Control+k");
  await p.locator(".palette input").fill("backlog");
  await scan("commands");
  await p.locator(".palette input").press("Enter");
  await p.locator(".tasklist").waitFor();
  assert.equal(await p.locator(".shell").getAttribute("data-compact"), "false");
  await nav("Board");
  await p.getByRole("button", { name: "Collapse Ready" }).click();
  assert.equal(await p.locator(".details").count(), 0);
  await p.getByRole("button", { name: "Expand Ready" }).click();
  await p.locator(".advanced-filters summary").click();
  const priority = p.locator(".filter-fields select").first();
  await priority.selectOption("High");
  await p.locator(".save-view input").fill("High priority");
  await p.locator(".save-view button").click();
  await p.getByText("Clear filters", { exact: true }).click();
  await p.locator(".details").waitFor();
  await p.locator(".saved-views").getByText("High priority").click();
  assert.equal(await priority.inputValue(), "High");
  await scan("filters");
  await p.getByText("Clear filters", { exact: true }).click();
  await p.locator(".advanced-filters summary").click();
  await p.keyboard.press("Alt+c");
  await p.locator("dialog input[name=title]").waitFor();
  assert.equal(await p.locator("dialog textarea").first().isVisible(), false);
  await p.getByText("More details").click();
  await p.getByLabel("Labels", { exact: true }).fill("Frontend,Design");
  await p.getByLabel("Remove Frontend").click();
  assert.equal(await p.locator("dialog [name=labels]").inputValue(), "Design");
  await scan("task");
  await p.locator("dialog input[name=title]").fill("Design brief");
  await p.locator("dialog input[name=another]").check();
  const post = p.waitForRequest((r) => r.method() === "POST");
  await p.locator("dialog input[name=title]").press("Control+Enter");
  assert.equal((await post).postDataJSON().fields.labels, "Design");
  await p.getByText("Tasks created · 1").waitFor();
  assert.equal(
    await p.locator("dialog input[name=title]:focus").inputValue(),
    "",
  );
  await p.keyboard.press("Escape");
  await nav("Customize");
  await p.locator(".stage-grip").first().dragTo(p.locator(".entry").nth(1));
  assert.equal(
    await p.locator(".entry input[aria-label=Name]").first().inputValue(),
    "Ready",
  );
  await p.locator(".entry .swatch").first().click();
  await p
    .locator(".color-popover:popover-open")
    .getByRole("button", { name: "#ef5350" })
    .click();
  assert.equal(
    await p.locator(".entry input[type=color]").first().inputValue(),
    "#ef5350",
  );
  await scan("workflow");
  await p.locator(".userChip").click();
  await p.getByText("Profile and security", { exact: true }).click();
  await p
    .locator(".confirmDialog")
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await p.locator(".content .box").first().waitFor();
  await scan("account");
  for (const [name, selector] of Object.entries({
    "Manage workspace": ".content form",
    Overview: ".deadlines",
    Planning: ".planner",
    "My work": ".work-switch",
    List: ".taskrow",
    Backlog: ".tasklist",
    Board: ".lanes",
  })) {
    await nav(name);
    await p.locator(selector).first().waitFor();
    await scan(name);
    await p.locator("aside .theme").click();
    await scan(`${name} alternate`);
    await p.locator("aside .theme").click();
  }
  await p.route("**/session", (route) =>
    route.fulfill({ json: { setup: false } }),
  );
  await p.reload();
  await p.getByLabel("Show password").click();
  assert.equal(await p.locator("[name=password]").getAttribute("type"), "text");
  await p.getByLabel("Hide password").click();
  await scan("login");
  assert.deepEqual(failures, []);
  console.log("Interface and automated accessibility checks passed");
} finally {
  await browser.close();
}
