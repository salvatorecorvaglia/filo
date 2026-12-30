# Phase 0 regression baseline

Run from the repository root with Node 24, pnpm 12.31.0, Docker Compose and Playwright Chromium installed.

```sh
pnpm check
pnpm build
pnpm test:coverage
pnpm test:regression
pnpm test:baseline
```

The Chromium regression suite uses the built web assets, intercepted HTTP and WebSocket requests and synthetic projects A and B. The Docker suite generates an independent Compose project, image tag and credentials. It runs API, mock agent, recovery, payload and concurrent edit tests and removes its stack on exit. It does not start a host-facing application or contact a model provider.

## Phase 1 regression gates

These three tests reproduced failures in Phase 0. They now fail the run on regression. The browser suite also verifies recovery from failed detail requests and failed refreshes after saving.

- BUG-01. The first tab must POST its task edit to project A after another tab selects B and the first tab changes theme.
- BUG-02. A review summary with null output and a failed detail request must not enable approval.
- BUG-03. A winning title-only edit on task 500 must retain the fixture description. The other eleven simultaneous writes must return 409.

## Reference observations

The recovery fixture has one owner, 200 tasks and 4,000 comments. The full response includes all activity. The board response has no activity rows and 20 comments per task. The drawer response for task 2 contains its 20 events. The concurrency fixture expands this to 1,000 tasks and 12 sessions.

On Node 24.18.0, coverage of the four loaded shared modules was 92.35% lines, 81.58% branches and 86.96% functions. Server and React code are excluded from this figure.

The initial production build emitted 425.01 kB JavaScript (129.58 kB gzip). Synthetic Chromium measurements counted 2,113 DOM elements at 100 cards and 19,213 at 1,000 cards. Sampled axe checks on Board, Planning, Agents, Extensions, Customize and Overview at 1366 and 390 pixels found no persistent violations. A mobile navigation contrast warning during theme switching cleared after 500 ms. These observations are local references, not pass thresholds.

The isolated Docker run measured 30 ms p95 including JSON parsing across 612 board reads with 12 users and 1,000 tasks. One concurrent edit succeeded and eleven returned 409. All three expected regression failures reproduced.
