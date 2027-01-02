import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { fixture, serveAsset } from "./fixture.mjs";

test("slow snapshots make progress during refresh bursts and reconnect after a disconnect", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.addInitScript(() => localStorage.setItem("language", "en"));
    const { session, data } = fixture();
    const requests = [];
    const sockets = [];
    await page.routeWebSocket("**/*", (ws) => sockets.push(ws));
    await page.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.hostname !== "filo.test") return route.abort();
      if (u.pathname === "/" || u.pathname.startsWith("/assets/"))
        return serveAsset(route, u.pathname);
      if (u.pathname.endsWith("/session"))
        return route.fulfill({ json: session });
      requests.push(route);
    });
    await page.goto("http://filo.test");
    const until = async (condition) => {
      for (let i = 0; i < 100 && !condition(); i++)
        await new Promise((resolve) => setTimeout(resolve, 30));
      assert.ok(condition());
    };
    await until(() => requests.length && sockets.length);
    for (let i = 0; i < 4; i++) {
      sockets[0].send("refresh");
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    assert.equal(requests.length, 1);
    await requests[0].fulfill({ json: data });
    await page.locator(".details").waitFor();
    await until(() => requests.length === 2);
    await requests[1].fulfill({
      json: { ...data, tasks: [{ ...data.tasks[0], title: "Updated" }] },
    });
    await page.getByText("Updated", { exact: true }).waitFor();
    await sockets[0].close();
    await page.getByText(/Disconnected/).waitFor();
    await page.getByText(/Live updates paused/).waitFor();
    await until(() => sockets.length === 2);
    sockets[1].send("refresh");
    await until(() => requests.length >= 3);
    await requests[2].fulfill({ json: data });
    await page.getByText("● Live").waitFor();
    await page.getByText("Live updates restored.").waitFor();
    await page.locator(".details").click();
    await until(() =>
      requests.some((r) => r.request().url().includes("task=")),
    );
    const old = requests.at(-1);
    await page.keyboard.press("Escape");
    await page.getByLabel("Current project").selectOption("B");
    await until(() => requests.at(-1).request().url().includes("/B?"));
    await requests.at(-1).fulfill({ json: data });
    await page.getByRole("heading", { name: "Project B" }).waitFor();
    const open = page.locator(".dashboard-link strong").first();
    await open.waitFor();
    assert.equal(await open.innerText(), "1");
    await old.fulfill({ json: { ...data, tasks: [] } }).catch(() => {});
    assert.equal(await page.locator("dialog").count(), 0);
    assert.equal(await open.innerText(), "1");
  } finally {
    await browser.close();
  }
});
