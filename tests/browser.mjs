import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";

const url = process.env.PUBLIC_URL;
assert.match(
  url ?? "",
  /^http:\/\/localhost:\d+$/,
  "Use a disposable local workspace",
);
const browser = await (process.env.BROWSER === "firefox"
  ? firefox
  : process.env.BROWSER === "webkit"
    ? webkit
    : chromium
).launch({ channel: process.env.CHANNEL });
const errors = [];
async function login() {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9000);
  await page.addInitScript({
    path: fileURLToPath(import.meta.resolve("axe-core/axe.min.js")),
  });
  await page.addInitScript(() => localStorage.setItem("language", "en"));
  const response = await page.goto(url);
  assert.match(
    response.headers()["content-security-policy"],
    /frame-ancestors 'none'/,
  );
  await page.locator("[name=email]").fill("release@example.org");
  await page.locator("[name=password]").fill("example-release-123");
  if (await page.locator("[name=key]").count()) {
    for (const [name, value] of Object.entries({
      key: process.env.SETUP_KEY,
      org: "Browser",
      project: "Quality",
      name: "Reviewer",
    }))
      await page.locator(`[name=${name}]`).fill(value);
  }
  await page.locator("form button[type=submit]").click();
  await page.getByText("● Live").waitFor();
  return page;
}
try {
  const p = await login(),
    q = await login();
  const scan = async (title) => {
    const issues = await p.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      });
      return result.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 2).map((n) => `${n.target} ${n.failureSummary}`),
      ]);
    });
    if (issues.length) {
      errors.push(title);
      console.log(title, JSON.stringify(issues));
    }
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      `${title} page overflow`,
    );
  };
  const nav = (name) =>
    p.locator("aside").getByRole("button", { name, exact: true }).click();
  const title = `Release ${Date.now()}`;
  await p.getByRole("button", { name: "New task" }).press("Enter");
  await p.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await p.locator("dialog").waitFor({ state: "detached" });
  const create = p.getByRole("button", { name: "New task" });
  assert.ok(
    await create.evaluate((el) => el === document.activeElement),
    "Closing the drawer should return focus to New task",
  );
  await create.press("Enter");
  await p.locator("[name=title]").fill(title);
  await p.locator("[name=description]").fill("Detail loaded independently");
  await p.locator("[name=priority]").selectOption("High");
  await p.getByText("Create task", { exact: true }).click();
  await q.getByText(title).waitFor();
  await scan("Board");
  await p
    .getByRole("button", { name: `Move ${title}`, exact: true })
    .press("ArrowRight");
  await q.locator(".lane").nth(2).getByText(title).waitFor();
  await p.locator(".details").filter({ hasText: title }).press("Enter");
  await p.locator("[name=text]").fill("Keyboard review");
  await p.getByRole("button", { name: "Comment", exact: true }).click();
  await p.getByText("Keyboard review", { exact: true }).first().waitFor();
  assert.equal(
    await p.locator("[name=description]").inputValue(),
    "Detail loaded independently",
  );
  await scan("Task");
  await p.locator("[name=status]").selectOption("Review");
  await p.getByText("Save changes").click();
  await q.locator(".lane").nth(3).getByText(title).waitFor();
  const toggleTheme = () => p.getByLabel("Toggle theme").click();
  const views = {
    Board: ".lanes",
    "My work": ".work-switch",
    Planning: ".planner",
    Backlog: ".tasklist",
    List: ".tasklist",
    Customize: ".custom",
    Overview: ".banner",
  };
  const extended = browser.browserType().name() === "chromium";
  for (const [tab, selector] of Object.entries(views)) {
    await nav(tab);
    await p.locator("article").locator(selector).first().waitFor();
    await p.evaluate(() => document.fonts.ready);
    for (const width of extended ? [1366, 761, 760, 390, 320] : [1366, 390]) {
      await p.setViewportSize({ width, height: 850 });
      const overflow = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.ok(
        overflow <= 1,
        `${tab} at ${width}px overflows by ${overflow}px`,
      );
      if (width === 390 || width === 1366) {
        await scan(`${tab} ${width}px`);
        if (extended) {
          await toggleTheme();
          await scan(`${tab} alternate theme ${width}px`);
          await toggleTheme();
        }
      }
    }
    if (!extended) await toggleTheme();
  }
  await nav("Board");
  await p.getByText(title).first().waitFor();
  await p.setViewportSize({ width: 1366, height: 850 });
  await p.locator("aside .userChip").click();
  await p.getByRole("button", { name: "Sign out" }).click();
  await p.getByText("Welcome back").waitFor();
  await scan("Login");
  assert.deepEqual(errors, []);
  console.log("Browser and accessibility checks passed");
} catch (error) {
  if (process.env.FILO_DIAGNOSTICS) {
    const pages = browser.contexts().flatMap((context) => context.pages());
    for (const [index, page] of pages.entries()) {
      await page
        .screenshot({
          path: `${process.env.FILO_DIAGNOSTICS}/page-${index}.png`,
          timeout: 5000,
        })
        .catch(console.error);
    }
  }
  throw error;
} finally {
  await browser.close();
}
