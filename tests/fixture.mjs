import { defaults } from "../packages/contracts/config.ts";
export function fixture() {
  const session = {
    org: "Demo",
    user: { id: "u", role: "Owner", name: "Maria", email: "m@example.org" },
    projects: ["A", "B"].map((id) => ({
      id,
      name: `Project ${id}`,
      role: "Lead",
    })),
  };
  const data = {
    revision: 0,
    admin: true,
    paused: false,
    doing: 0,
    review: 0,
    settings: defaults(),
    people: [],
    tasks: [
      {
        num: 1,
        version: 1,
        complete: false,
        sprint: null,
        assignee: null,
        due: null,
        title: "Initial",
        description: "",
        status: "Ready",
        priority: "Low",
        labels: "",
        archived: false,
        extras: {},
      },
    ],
    activity: [],
    runs: [
      {
        id: "r",
        agent: "a",
        num: 1,
        version: 1,
        state: "review",
        sprint: null,
        created: new Date(0).toISOString(),
        requested_by: "Maria",
        reviewed_by: null,
        attempts: 1,
        error: null,
        tokens: null,
        output: null,
      },
    ],
    agents: [],
    sprints: [],
    installed: [],
    code: "FIL",
    burn: [],
    flow: { throughput: 0, hours: null },
  };
  return { session, data };
}
export function serveAsset(route, path) {
  return route.fulfill({
    path: `apps/web/dist${path === "/" ? "/index.html" : path}`,
  });
}
export async function boardPage(browser, data, session, viewport) {
  const page = await browser.newPage({
    viewport,
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "UTC",
  });
  await page.addInitScript(() => localStorage.setItem("language", "en"));
  await page.routeWebSocket("**/*", () => {});
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "filo.test") return route.abort();
    const path = url.pathname;
    if (path === "/" || path.startsWith("/assets/"))
      return serveAsset(route, path);
    return route.fulfill({ json: path.endsWith("/session") ? session : data });
  });
  return page;
}
