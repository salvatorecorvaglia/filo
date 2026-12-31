# Contributing to Filo

Thanks for helping improve Filo. This guide covers local setup, the checks we expect before a pull request, and how changes are reviewed.

## Development setup

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Use Node.js 24, pnpm 12 and a running Docker engine with Compose v2. The command initializes `.env` with OpenSSL, starts PostgreSQL on 127.0.0.1:55432 in the separate `filo-dev` project, waits for readiness and applies migrations. Restart the command after changing SQL migrations or `.env`.

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Development overrides `PUBLIC_URL` to match this origin. Vite serves the frontend with hot reload and proxies `/api/` (including WebSockets), `/health`, `/live` and `/ready` to Fastify on 127.0.0.1:3001. Node restarts Fastify when imported server files change.

Ctrl+C stops both Node servers. To stop PostgreSQL while keeping your data, run:

```sh
docker compose -p filo-dev -f compose.dev.yaml down
```

For a full containerized stack, follow the [quick start](README.md#quick-start):

```sh
sh scripts/init.sh
docker compose up -d --build
```

`scripts/init.sh` creates `.env` and generates missing secrets. Never commit `.env` or private data.

## Project layout

| Path                                     | Contents                                              |
| ---------------------------------------- | ----------------------------------------------------- |
| [apps/web](apps/web)                     | React interface and API client                        |
| [apps/server](apps/server)               | Fastify routes, agent execution, and migration runner |
| [packages/contracts](packages/contracts) | Shared TypeScript types and validation schemas        |
| [packages/database](packages/database)   | Numbered SQL migrations                               |
| [scripts](scripts)                       | Workspace initialization                              |
| [tests](tests)                           | Smoke, browser, concurrency, and performance tests    |

The Fastify factory in `apps/server/app.ts` registers routes without binding a port or starting the worker. The process entry point owns migrations, background tasks and shutdown. Use `app.inject` for route tests and close the app after each fixture.

Define request and response schemas in `packages/contracts` and derive TypeScript types from them. Keep deployment policy and database access on the server. Preserve v1 response fields, including nullable values and role-specific omissions. API errors expose a stable `code` and a human-readable `message`. Run `pnpm test:coverage` for loaded TypeScript modules in the contracts, server and web directories, then `pnpm test:baseline` for the isolated PostgreSQL suite.

## Making changes

- Keep changes focused on the issue or feature being addressed.
- Follow the existing code style. Shared TypeScript types live in `packages/contracts/`, server code in `apps/server/`, and UI code in `apps/web/`.
- Use strict TypeScript; avoid `any` and keep validation in Zod schemas alongside the shared types.
- Add or update tests for behavior changes.
- Add a database migration as a new numbered file in `packages/database/` (for example, `008.sql`). Never edit a migration that has already been released.

## Checks before opening a pull request

Run these from the repository root:

```sh
pnpm check
pnpm build
```

`pnpm check` runs Biome linting and formatting. Use `pnpm format` or `pnpm lint` to fix issues automatically. `pnpm build` type-checks the project and builds the web interface.

With the image built and the Compose database running, run the smoke tests in a temporary database:

```sh
docker compose build app
docker compose up --wait db
sh tests/smoke.sh
```

The default smoke tests require no external model provider. To include a live provider, export `FILO_TEST_ENDPOINT`, `FILO_TEST_MODEL`, and optionally `FILO_TEST_KEY`, then run `sh tests/smoke.sh --provider`.

### Release checks

CI runs the following checks after installing dependencies. The Docker suites create separate projects with random credentials and clean up their own resources. Set `FILO_BROWSER_PORT` to change the isolated browser port from 38675.

```sh
pnpm check
pnpm build
pnpm test:coverage
pnpm exec playwright install --with-deps chromium firefox webkit
pnpm test:regression
pnpm test:scale
pnpm test:baseline
sh tests/browser-isolated.sh
```

The Node coverage report includes imported TypeScript modules. Chromium separately reports executed ranges of the production JavaScript bundle, including dependencies. Neither figure measures whole-project line coverage.

The scale suite measures three samples per rendering mode with 1,000 variable-height cards. It compares normal rendering with browser-managed offscreen layout and requires a median mount below five seconds. Boards with 250 or more tasks retain all focus and drop targets while browsers can skip offscreen layout. This preserves keyboard navigation and avoids estimating which React cards to unmount.

The baseline runs smoke, security, agent, performance and concurrency checks. The test fixture has 200 tasks and 4,000 comments. Board, drawer and agent snapshots must stay under 100,000 bytes and 6,000 bytes when gzipped. The 12-user, 1,000-task read test requires p95 below 1.5 seconds including JSON parsing. Run the fixture scripts through the isolated baseline because they insert data.

## Submitting a pull request

1. Open an issue first for significant features or breaking changes so the approach can be discussed.
2. Create a branch from `main` and make your changes there.
3. Update `README.md`, `.env.example`, or other docs when behavior or configuration changes.
4. Record user-facing changes under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), following the existing Keep a Changelog categories.
5. Open a pull request using the provided template. Describe what changed, link the related issue, and list how you tested it.

Keep commits focused and use clear messages that explain the reason for the change.
