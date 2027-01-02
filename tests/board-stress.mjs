import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardPage, fixture } from "./fixture.mjs";

const browser = await chromium.launch();
try {
  const { session, data } = fixture();
  const template = data.tasks[0];
  const page = await boardPage(browser, data, session, {
    width: 1366,
    height: 850,
  });
  const cdp = await page.context().newCDPSession(page);
  async function heap() {
    await cdp.send("HeapProfiler.collectGarbage");
    return Math.round(
      (await cdp.send("Runtime.getHeapUsage")).usedSize / 1048576,
    );
  }
  const settle = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
  for (const size of [1000, 5000, 10000]) {
    data.tasks = Array.from({ length: size }, (_, i) => ({
      ...template,
      num: i + 1,
      title: `Scale task ${i + 1}`,
      status: ["Ready", "Review", "In progress", "Backlog"][i % 4],
    }));
    await page.goto("http://filo.test");
    await page.locator(`#grip-${size}`).waitFor({ state: "attached" });
    await settle();
    const mount = Math.round(await page.evaluate(() => performance.now()));
    const start = performance.now();
    const updated = page.waitForResponse((r) =>
      r.url().includes("/projects/A?"),
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await (await updated).finished();
    await page.locator("[data-state=live]").waitFor();
    await settle();
    console.log({
      size,
      mountMs: mount,
      refreshMs: Math.round(performance.now() - start),
      heapMiB: await heap(),
    });
    assert.equal(await page.locator(".details").count(), size);
    await page.locator(`#grip-${size}`).focus();
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      `grip-${size}`,
    );
  }
  data.tasks = data.tasks.slice(0, 1000);
  // Changing the fixture only affects subsequent requests. Start navigation
  // with the same 1,000 mounted cards used for every heap sample.
  await page.reload();
  await page.locator("#grip-1000").waitFor({ state: "attached" });
  assert.equal(await page.locator(".details").count(), 1000);
  const picker = page.locator('aside select[aria-label="Current project"]');
  const samples = [];
  for (let i = 0; i < 16; i++) {
    const id = i % 2 ? "A" : "B";
    await picker.selectOption(id);
    await page.locator(".banner h2", { hasText: `Project ${id}` }).waitFor();
    await page.locator(".dashboard-link").first().click();
    await page.locator(".details").first().waitFor();
    await page.locator(".details").first().press("Enter");
    await page.locator("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog").waitFor({ state: "detached" });
    await settle();
    if (i % 4 === 3) samples.push(await heap());
  }
  console.log("Heap MiB after 4/8/12/16 project switches", samples);
  assert.ok(
    samples.at(-1) <= samples[0] + 15,
    "Retained heap grew by over 15 MiB",
  );
} finally {
  await browser.close();
}
