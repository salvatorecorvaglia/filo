import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { boardPage, fixture } from "./fixture.mjs";

const browser = await chromium.launch();
try {
  const { data, session } = fixture();
  data.tasks[0].title = `Review ${"LongLabel".repeat(12)}`;
  const page = await boardPage(browser, data, session, {
    width: 1366,
    height: 850,
  });
  await page.goto("http://filo.test");
  await page.locator(".details").waitFor();
  await page
    .locator('.sync-state[data-state="live"]')
    .waitFor({ timeout: 5000 });
  const toggle = page.locator("aside .theme");
  const capture = async () => {
    await page.mouse.move(0, 0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0, 0);
    });
    // Font swaps and layout after a viewport change may span several frames.
    let previous;
    for (let frame = 0; frame < 6; frame++) {
      const shot = await page.screenshot({
        animations: "disabled",
        caret: "hide",
      });
      const hash = createHash("sha256").update(shot).digest("hex");
      if (previous === hash) return hash;
      previous = hash;
    }
    assert.fail("Board rendering did not settle");
  };
  for (const locale of ["EN", "IT"]) {
    await page
      .locator("aside .languageOption")
      .filter({ hasText: locale })
      .click();
    await page.locator(`html[lang="${locale.toLowerCase()}"]`).waitFor();
    for (const width of [1366, 761, 760, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      await toggle.click();
      const dark = await capture();
      await toggle.click();
      const light = await capture();
      assert.notEqual(dark, light, `Theme did not change at ${width}px`);
      await toggle.click();
      assert.equal(
        await capture(),
        dark,
        `Theme did not restore at ${width}px in ${locale}`,
      );
      await toggle.click();
      const layout = await page.evaluate(() => {
        const card = document.querySelector(".details");
        const lane = card.closest(".lane");
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          card: card.scrollWidth - card.clientWidth,
          lane: lane.scrollWidth - lane.clientWidth,
        };
      });
      for (const [name, value] of Object.entries(layout))
        assert.ok(
          value <= 1,
          `${locale} ${width}px ${name} overflow ${value}px`,
        );
    }
  }
  console.log(
    "Board visual round trips passed in both languages across five widths",
  );
} finally {
  await browser.close();
}
