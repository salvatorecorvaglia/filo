import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardPage, fixture } from "./fixture.mjs";

const browser = await chromium.launch();
try {
  const { data, session } = fixture();
  session.user.id = "3b18a064-8ce6-4d60-b525-e6662a5a66db";
  data.tasks[0].title = `Review ${"LongLabel".repeat(12)}`;
  const page = await boardPage(browser, data, session, {
    width: 1366,
    height: 850,
  });
  await page.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
  await page.goto("http://filo.test");
  await page.locator(".details").waitFor();
  await page
    .locator('.sync-state[data-state="live"]')
    .waitFor({ timeout: 5000 });
  page.setDefaultTimeout(5000);
  const navigate = (name) =>
    page
      .locator("aside nav")
      .getByRole("button", { name, exact: true })
      .click();
  await page.locator(".page-header .primary").click();
  await page.locator("dialog input[name=title]:focus").waitFor();
  await page.locator("dialog").getByText("Cancel", { exact: true }).click();
  await navigate("Planning");
  await page.locator(".plan-sprint summary").click();
  await page.locator(".plan-sprint input[name=name]").waitFor();
  await page.locator(".project-metrics summary").click();
  await page.locator(".metrics").waitFor();
  for (const width of [320, 390, 761, 1366]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      `Planning overflow at ${width}`,
    );
  }
  await page.locator(".breadcrumbs").getByText("Project A").click();
  await page.locator(".lanes").waitFor();
  await navigate("Backlog");
  await page.getByText(/The backlog is empty/).waitFor();
  assert.equal(await page.locator(".tasklist form").count(), 0);
  await navigate("List");
  await page.locator(".taskrow input[type=checkbox]").first().check();
  await page.getByText("Clear selection").click();
  assert.equal(await page.locator(".tasklist form").count(), 0);
  await navigate("Customize");
  await page.locator(".custom .page-title .sync-state").waitFor();
  assert.ok(await page.locator(".custom .page-header .primary").isDisabled());
  const checkWidths = async () => {
    for (const width of [320, 390, 761, 1366]) {
      await page.setViewportSize({ width, height: 850 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `Page overflow at ${width}px`,
      );
    }
  };
  await checkWidths();
  const task = data.tasks[0];
  data.tasks.push(
    {
      ...task,
      num: 2,
      title: "Due first",
      due: "2027-01-03",
      assignee: session.user.id,
    },
    {
      ...task,
      num: 3,
      title: "Finished",
      complete: true,
      due: "2027-01-01",
      assignee: session.user.id,
    },
  );
  await navigate("Overview");
  await page.locator(".deadlines time").waitFor();
  assert.deepEqual(
    await page.locator(".dashboard-link strong").allTextContents(),
    ["2", "1", "None"],
  );
  assert.equal(
    await page.locator(".deadlines time").getAttribute("datetime"),
    "2027-01-03",
  );
  await checkWidths();
  await page.route("**/projects/B?*", (route) =>
    route.fulfill({
      json: {
        ...data,
        tasks: [
          {
            ...task,
            title: "B only",
            sprint: 1,
            assignee: session.user.id,
            due: "2020-01-01",
          },
          { ...task, num: 4, sprint: 1, complete: true },
        ],
        sprints: [
          {
            id: 1,
            state: "active",
            name: "Sprint B",
            goal: "Test",
            starts: "2020-01-01",
            ends: "2020-01-14",
            capacity: 3,
            committed: 3,
            delivered: null,
          },
        ],
      },
    }),
  );
  await page.getByLabel("Current project").selectOption("B");
  await page.locator(".lanes").waitFor();
  await navigate("Overview");
  await page.locator(".sprint-progress").waitFor();
  assert.match(
    await page.locator(".sprint-progress").innerText(),
    /1 of 2 completed/,
  );
  assert.equal(await page.locator(".deadline-title").innerText(), "B only");
  assert.match(await page.locator(".deadlines time").innerText(), /Overdue/);
  await checkWidths();
  await page.getByLabel("Current project").selectOption("A");
  await page.locator(".lanes").waitFor();
  await navigate("Overview");
  await page.locator(".deadlines time").waitFor();
  assert.equal(await page.locator(".deadline-title").innerText(), "Due first");
  assert.equal(await page.locator(".sprint-progress").count(), 0);
  await navigate("My work");
  await page.locator(".agenda-item").first().waitFor();
  assert.equal(await page.locator(".agenda-item").count(), 2);
  assert.equal(
    await page.locator('[data-group="completed"] b').innerText(),
    "Finished",
  );
  await checkWidths();
  await page.locator(".agenda-item").first().click();
  assert.equal(
    await page.locator("dialog input[name=title]").inputValue(),
    "Due first",
  );
  await page.keyboard.press("Escape");
  const search = page.getByLabel("Search tasks");
  await search.fill("Due first");
  await page.locator('[data-group="completed"]').waitFor({ state: "detached" });
  await page.locator(".work-switch").getByText("Board").click();
  await page.locator(".details").waitFor();
  assert.equal(await search.inputValue(), "Due first");
  await navigate("Overview");
  await navigate("My work");
  await page.locator(".lanes").waitFor();
  await search.fill("");
  await page.locator(".work-switch").getByText("Agenda").click();
  await page.locator('[data-group="completed"]').waitFor();
  await navigate("Overview");
  data.tasks.splice(1);
  await page.locator(".dashboard-link").first().click();
  await page.locator(".details").waitFor();
  const toggle = page.locator("aside .theme");
  await page.locator('.sync-state[data-state="live"]').waitFor();
  // Compare rendered styles and dimensions independently of font rasterization.
  async function switchTheme(theme) {
    await toggle.click();
    await page
      .locator(theme === "dark" ? "main.dark" : "main:not(.dark)")
      .waitFor();
    await page.mouse.move(0, 0);
    const state = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const surfaces = {};
      for (const selector of ["main", "aside", ".lane", ".card", ".details"]) {
        const element = document.querySelector(selector);
        const { backgroundColor, color, borderColor } =
          getComputedStyle(element);
        const { width, height } = element.getBoundingClientRect();
        surfaces[selector] = {
          backgroundColor,
          color,
          borderColor,
          width,
          height,
        };
      }
      return { saved: localStorage.getItem("theme"), surfaces };
    });
    assert.equal(state.saved, theme);
    return state.surfaces;
  }
  for (const locale of ["EN", "IT"]) {
    await page
      .locator("aside .languageOption")
      .filter({ hasText: locale })
      .click();
    await page.locator(`html[lang="${locale.toLowerCase()}"]`).waitFor();
    for (const width of [1366, 761, 760, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      const context = `${width}px in ${locale}`;
      const dark = await switchTheme("dark");
      const light = await switchTheme("light");
      for (const selector of ["main", ".lane", ".card"]) {
        assert.notEqual(
          dark[selector].backgroundColor,
          light[selector].backgroundColor,
          `${selector} background did not change at ${context}`,
        );
      }
      assert.notEqual(
        dark.main.color,
        light.main.color,
        `Text color did not change at ${context}`,
      );
      assert.deepEqual(
        await switchTheme("dark"),
        dark,
        `Dark theme did not restore at ${context}`,
      );
      assert.deepEqual(
        await switchTheme("light"),
        light,
        `Light theme did not restore at ${context}`,
      );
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
