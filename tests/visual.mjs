import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { boardPage, fixture } from "./fixture.mjs";

const update = process.argv.includes("--update");
const browser = await chromium.launch();
async function compare(page, name) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ animations: "disabled", caret: "hide" });
  const path = `tests/visual/${name}.png`;
  if (update) {
    await mkdir("tests/visual", { recursive: true });
    await writeFile(path, png);
    return;
  }
  const expected = await readFile(path);
  const difference = await page.evaluate(
    async (images) => {
      const [a, b] = await Promise.all(
        images.map(async (image) => {
          const bytes = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(
            new Blob([bytes], { type: "image/png" }),
          );
          const { width, height } = bitmap;
          if (width !== innerWidth || height !== innerHeight)
            throw Error("Screenshot dimensions changed");
          const ctx = new OffscreenCanvas(width, height).getContext("2d");
          ctx.drawImage(bitmap, 0, 0);
          return ctx.getImageData(0, 0, width, height).data;
        }),
      );
      let changed = 0;
      for (let i = 0; i < a.length; i += 4)
        if (
          Math.max(
            Math.abs(a[i] - b[i]),
            Math.abs(a[i + 1] - b[i + 1]),
            Math.abs(a[i + 2] - b[i + 2]),
          ) > 48
        )
          changed++;
      return changed / (a.length / 4);
    },
    [expected, png].map((buffer) => buffer.toString("base64")),
  );
  console.log(name, difference);
  if (difference > 0.015) {
    await mkdir("test-results", { recursive: true });
    await writeFile(`test-results/${name}.png`, png);
    assert.fail(`${name} changed by ${(difference * 100).toFixed(2)}%`);
  }
}
try {
  for (const width of [1366, 390]) {
    const { data, session } = fixture();
    data.runs = [];
    const page = await boardPage(browser, data, session, {
      width,
      height: 844,
    });
    await page.goto("http://filo.test");
    await page.locator(".details").waitFor();
    if (width === 390) await page.getByLabel("Toggle theme").click();
    await compare(page, `board-${width}`);
    await page.locator(".details").click();
    await page.locator("dialog").waitFor();
    await page
      .getByText("Loading task details…")
      .waitFor({ state: "detached" });
    await compare(page, `drawer-${width}`);
    await page.close();
  }
} finally {
  await browser.close();
}
