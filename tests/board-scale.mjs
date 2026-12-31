import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { chromium } from "playwright";
import { boardPage, fixture } from "./fixture.mjs";

const html = readFileSync("apps/web/dist/index.html", "utf8");
const bytes = [
  ...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g),
].reduce((sum, m) => sum + statSync(`apps/web/dist${m[1]}`).size, 0);
assert.ok(bytes > 0 && bytes < 450000, `Initial JS bytes ${bytes}`);
const browser = await chromium.launch();
try {
  const { data, session } = fixture();
  data.runs = [];
  data.tasks = Array.from({ length: 1000 }, (_, i) => ({
    ...data.tasks[0],
    num: i + 1,
    title: `Task ${i + 1} ${"Detailed planning ".repeat(i % 5)}`,
    status: ["Ready", "In progress", "Review", "Done"][i % 4],
    labels: i % 3 ? "" : "Quality,Release",
    comments: i % 7,
  }));
  const page = await boardPage(browser, data, session, {
    width: 1366,
    height: 850,
  });
  const samples = [[], []];
  for (let round = 0; round < 6; round++) {
    const skip = round % 2;
    await page.goto("http://filo.test");
    if (!skip)
      await page.addStyleTag({
        content:
          ".lanes[data-large] .slot{content-visibility:visible!important}",
      });
    await page.waitForFunction(
      () => document.querySelectorAll(".details").length === 1000,
      null,
      { timeout: 5000 },
    );
    assert.equal(
      await page
        .locator(".slot")
        .first()
        .evaluate((el) => getComputedStyle(el).contentVisibility),
      skip ? "auto" : "visible",
    );
    const result = await page.evaluate(async () => {
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
      await document.fonts.ready;
      await frame();
      await frame();
      const mounted = performance.now();
      const lane = document.querySelector(".lane");
      const start = performance.now();
      for (let i = 0; i < 6; i++) {
        document.querySelector(".lanes").style.width = i % 2 ? "100%" : "93%";
        lane.getBoundingClientRect();
      }
      return { mounted, reflow: performance.now() - start };
    });
    samples[skip].push(result);
    assert.equal(await page.locator(".details").count(), 1000);
    await page.locator("#grip-1000").focus();
    assert.ok(
      await page
        .locator("#grip-1000")
        .evaluate((el) => el === document.activeElement),
    );
    await page.locator(".details").last().press("Enter");
    await page.locator("dialog").waitFor();
    await page.keyboard.press("Escape");
  }
  for (const [i, group] of samples.entries()) {
    const median = (key) => group.map((x) => x[key]).sort((a, b) => a - b)[1];
    console.log(
      i ? "content-visibility" : "full rendering",
      median("mounted"),
      "ms mounted",
      median("reflow"),
      "ms reflow",
    );
    assert.ok(
      median("mounted") < 5000,
      "1,000-card board exceeds 5 second median",
    );
  }
} finally {
  await browser.close();
}
