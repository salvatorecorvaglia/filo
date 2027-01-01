import assert from "node:assert/strict";
import { after, test } from "node:test";
import { chromium } from "playwright";
import postgres from "postgres";
import { authorization } from "../apps/server/access.ts";
import { plan } from "../apps/server/planning.ts";
import { mutateTask } from "../apps/server/tasks.ts";
import { build } from "../node_modules/postgres/src/build.js";
import {
  multiline,
  openBoard,
  queuedWrite,
  twoCards,
} from "./fixtures/stabilization.mjs";

let browser;
async function board(t, prepare) {
  browser ??= await chromium.launch();
  return openBoard(t, browser, prepare);
}
after(() => browser?.close());

test("BUG-01 points edit preserves multiline values", async (t) => {
  const { page } = await board(t, multiline);
  await page.locator(".details").click();
  await page.locator("dialog [name=points]").fill("3");
  const post = page.waitForRequest((r) => r.method() === "POST");
  await page.locator("dialog form").first().locator("[type=submit]").click();
  assert.deepEqual((await post).postDataJSON().fields, { points: 3 });
});

test("BUG-02 canceled cross-tab reload allows recovery", async (t) => {
  const { page } = await board(t);
  await page.locator(".details").click();
  await page.locator("dialog [name=title]").fill("dirty");
  const prompt = page.waitForEvent("dialog");
  await page.evaluate(() =>
    new BroadcastChannel("filo-session").postMessage("changed"),
  );
  const dialog = await prompt;
  assert.equal(dialog.type(), "beforeunload");
  await dialog.dismiss();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const retry = page.getByRole("button", { name: "Retry refresh" });
  await retry.waitFor();
  assert.equal(await page.locator(".shell").isVisible(), false);
  const read = page
    .waitForRequest(
      (r) => r.method() === "GET" && r.url().includes("/api/v1/"),
      { timeout: 1500 },
    )
    .catch(() => null);
  await retry.click();
  assert.ok(await read, "Retry did not initiate a recovery request");
  await retry.waitFor({ state: "detached" });
  assert.equal(await page.locator("dialog [name=title]").inputValue(), "dirty");
});

test("BUG-03 dragging within a card leaves order unchanged", async (t) => {
  const { page, writes } = await board(t, twoCards);
  const grip = page.locator("#grip-1");
  await grip.hover();
  const box = await grip.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x - 8, y);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 8, y, { steps: 4 });
  await page.locator(".floating").waitFor();
  await page.mouse.move(x - 12, y, { steps: 4 });
  await page.mouse.up();
  await page.locator(".floating").waitFor({ state: "detached" });
  assert.deepEqual(writes, []);
});

test("BUG-04 session revoked while waiting for lock rejects comment", async () => {
  const { db, id, writes } = queuedWrite();
  const context = await authorization(db).access({ id }, "session", true);
  await assert.rejects(
    mutateTask(db, context, { type: "comment", num: 1, text: "Pending" }),
    { statusCode: 401 },
  );
  assert.deepEqual(writes, []);
});

test("BUG-05 sprint close fits driver parameter budget", async (t) => {
  const sql = postgres();
  t.after(() => sql.end());
  let activity = false;
  function tx(strings, ...args) {
    if (!strings.raw) return sql(strings, ...args);
    const query = strings.join(" ");
    if (query.includes("select position from tasks")) return [];
    if (query.includes("select * from sprints"))
      return [{ id: 1, state: "active" }];
    if (query.includes("select num,status,extras"))
      return Array.from({ length: 13107 }, (_, i) => ({
        num: i + 1,
        status: "Ready",
        extras: {},
      }));
    if (query.includes("insert into activity")) activity = true;
    // Compile the actual tagged statements without connecting to PostgreSQL.
    build(sql(strings, ...args), sql.options);
    return [];
  }
  await plan(
    tx,
    { id: crypto.randomUUID(), settings: null, doing: 0, review: 0 },
    crypto.randomUUID(),
    { type: "close", sprint: 1, to: null },
  );
  assert.ok(activity);
});
