# Contributing to Filo 🧵

Thanks for helping improve Filo. This guide covers local setup, the checks we expect before a pull request, and how changes are reviewed.

## Development setup

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The command initializes `.env.dev` with OpenSSL, starts PostgreSQL on 127.0.0.1:55432 in the separate `filo-dev` project, waits for readiness and applies migrations. Restart the command after changing SQL migrations or `.env.dev`.

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) (use `127.0.0.1`, not `localhost`). Development overrides `PUBLIC_URL` to match this origin. Vite serves the frontend with hot reload and proxies `/api/` (including WebSockets), `/health`, `/live` and `/ready` to Fastify on 127.0.0.1:3001. Node restarts Fastify when imported server files change.

Development uses the separate `filo-dev-isolated-data` volume. Existing `filo-dev_data` volumes are left untouched. Export the old dev database before switching and restore it into the new volume if you need that data.

Ctrl+C stops both Node servers. To stop PostgreSQL while keeping your data, run:

```sh
docker compose --env-file .env.dev -p filo-dev -f compose.dev.yaml down
```

For a full containerized stack, follow the [quick start](README.md#quick-start):

```sh
sh scripts/init.sh
docker compose up -d --build
```

`scripts/init.sh` creates `.env` and generates missing secrets. Never commit `.env` or private data.

## Making changes

- Keep changes focused on the issue or feature being addressed.
- Follow the existing code style. Shared TypeScript types live in `packages/contracts/`, server code in `apps/server/`, and UI code in `apps/web/`.
- Use strict TypeScript; avoid `any` and keep validation in Zod schemas alongside the shared types.
- Add or update tests for behavior changes.
- Add a database migration as a new numbered file in `packages/database/` (for example, `007.sql`). Never edit a migration that has already been released.

## Checks before opening a pull request

Run these from the repository root:

```sh
pnpm audit --audit-level high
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

The smoke tests use a temporary PostgreSQL database and require no external services.

### Release checks

```sh
pnpm audit --audit-level high
pnpm check
pnpm build
pnpm test:coverage
pnpm exec playwright install --with-deps chromium firefox webkit
pnpm test:regression
pnpm test:interface
pnpm test:scale
pnpm test:stress
pnpm test:baseline
sh tests/browser-isolated.sh
```

The stress test loads the production build in Chromium. It checks mounted card counts, keyboard focus and retained heap after switching projects. Compare refresh and mount timings on the same machine under similar load. CI records timings for diagnosis and only enforces the functional checks and heap growth limit.

### Where to verify changes

| Change                       | Behavior to preserve                                                                                                                                             | Checks                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Session and project access   | A background refresh preserves the active project and drafts. Recovery rechecks all prior grants. The server verifies access again after acquiring a write lock. | `tests/web-domain.test.mjs`, `tests/access.test.mjs`, `tests/stabilization.mjs`            |
| Mutations and live updates   | Retries after uncertain writes reuse the operation key. Disconnected clients release subscriptions and timers.                                                   | `tests/receipts.test.mjs`, `tests/realtime.test.mjs`, `tests/phase0.mjs`                   |
| API contracts and migrations | Validate requests and responses with the shared schemas in `packages/contracts`. Exercise clean installs and upgrades in disposable databases.                   | `tests/contracts.test.mjs`, `tests/upgrades.sh`, `tests/performance.mjs`                   |
| Board performance            | Keep keyboard and drag targets mounted. Compare compact and legacy payload sizes, concurrent reads and browser memory.                                           | `tests/board-scale.mjs`, `tests/board-stress.mjs`, `tests/snapshot-scale.mjs`              |
| Interface and localization   | Check focus, dialog dismissal, English and Italian text, narrow screens and long labels.                                                                         | `tests/phase0.mjs`, `tests/interface.mjs`, `tests/visual.mjs`, `tests/browser-isolated.sh` |

Node coverage measures the TypeScript files selected by the package script. It excludes React TSX components. Use the browser suites to verify interactions and review their bundle coverage separately.

## Submitting a pull request

1. Open an issue first for significant features or breaking changes so the approach can be discussed.
2. Create a branch from `main` and make your changes there.
3. Update `README.md`, `.env.example`, or other docs when behavior or configuration changes.
4. Record user-facing changes under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), following the existing Keep a Changelog categories.
5. Open a pull request using the provided template. Describe what changed, link the related issue, and list how you tested it.

Keep commits focused and use clear messages that explain the reason for the change.

---

Happy coding! 🧵
