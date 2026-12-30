# Filo

Filo is a self-hosted project board for teams. Track tasks on a shared board, plan sprints, and assign work to people or agents. The React interface and Fastify API run in one container, with PostgreSQL 17 storing workspace data.

## Quick start

From the repository root, use Docker with Compose v2, a POSIX shell, and OpenSSL.

```sh
sh scripts/init.sh
docker compose up -d --build
docker compose logs app | grep 'Setup key:' | tail -1
```

Compose starts PostgreSQL, runs the database migrations, and then starts Filo. If the key hasn't appeared yet, wait for the app to start and repeat the last command.

Open [http://localhost:3000](http://localhost:3000) and enter the setup key to create your workspace and first account. If you set `SETUP_KEY` in `.env`, use that value instead. Until setup is complete, the default key changes each time the app starts.

Create a project and add tasks with priorities, labels, due dates, and estimates. Invite teammates using single-use links that expire after 48 hours. You can customize fields, set work-in-progress limits, and follow sprint progress in the burndown chart.

## Configuration

The initialization script creates `.env` and generates missing secrets. Keep this file private and preserve it across upgrades. See [.env.example](.env.example) for the available settings.

| Variable          | Purpose                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `PORT`            | Host port on the loopback interface. Defaults to `3000`.                                               |
| `PUBLIC_URL`      | Browser-facing origin, including scheme and any nonstandard port. Defaults to `http://localhost:3000`. |
| `PGDATABASE`      | Database to use. Defaults to `postgres`.                                                               |
| `DB_PASSWORD`     | PostgreSQL administrator password used during initialization and migrations.                           |
| `APP_DB_PASSWORD` | Password for the application's `filo_runtime` database role.                                           |
| `FILO_MASTER_KEY` | 32 bytes encoded as 64 hex characters. Required to decrypt stored provider keys.                       |
| `SETUP_KEY`       | Optional fixed key for initial workspace creation.                                                     |

To serve Filo over HTTPS, adapt the [Caddyfile](deploy/Caddyfile) on the host. Set `PUBLIC_URL` to the external HTTPS origin and match the proxy's upstream port to `PORT`. Run `docker compose up -d` after changing settings. Check [readiness](http://localhost:3000/ready) or run `docker compose ps` to verify startup.

### Optional AI provider

For model-backed agents, configure a model name, a base URL reachable from the app container, and an API key if required. Filo appends `/chat/completions` to the base URL. For example, enter `https://provider.example/v1` for an OpenAI-compatible endpoint at `https://provider.example/v1/chat/completions`.

When editing a provider, leave the key blank to retain the saved credential. To clear it, select **Remove saved key**. Changing the endpoint requires replacing or explicitly removing any existing key.

### External agent retries

Use a fresh request UUID for each operation. Retry with the same UUID and payload to receive the original response. Reusing an ID with different content returns HTTP 409. Migration 008 cannot reconstruct payloads for older requests, so those IDs also return 409. Refresh the work list and verify the prior operation before issuing another request.

## Backups and recovery

With the stack running, create a database dump before upgrading. The script prints the file path and defaults to the `backups/` directory.

```sh
sh scripts/backup.sh
```

Keep a separate secure copy of `.env`. **The database dump alone cannot recover encrypted provider keys.**

Restore a trusted dump into a new database using the path printed by the backup script.

```sh
sh scripts/restore.sh backups/your-backup.dump filo_recovery
```

The script refuses to overwrite an existing database. It applies migrations, clears sessions and invitations, revokes agent tokens, pauses automation, and cancels queued or active runs in the recovered copy. The live database stays selected. After reviewing the copy, set `PGDATABASE=filo_recovery` in `.env` and run `docker compose up -d` to switch.

## Development

Use Node.js 24 and pnpm 12.31.0 to match the [Docker build](Dockerfile).

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

`pnpm check` runs Biome. `pnpm build` type-checks the project and builds the web interface. Run `docker compose up -d --build` to try your changes in the running stack.

With the image built and the Compose database running, run the API and agent smoke tests in a temporary database.

```sh
sh tests/smoke.sh
```

The default smoke tests require no external model provider. To include a live provider, export `FILO_TEST_ENDPOINT`, `FILO_TEST_MODEL`, and optionally `FILO_TEST_KEY`, then run `sh tests/smoke.sh --provider`.

| Path                                   | Contents                                                     |
| -------------------------------------- | ------------------------------------------------------------ |
| [apps/web](apps/web)                   | React interface and API client                               |
| [apps/server](apps/server)             | Fastify routes, agent execution, and migration runner        |
| [apps](apps)                           | Shared TypeScript types and validation schemas               |
| [packages/database](packages/database) | Numbered SQL migrations                                      |
| [tests](tests)                         | Smoke, browser, concurrency, performance, and recovery tests |

---

## Contributing 🤝

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## Changelog 📜

Detailed release history and version changes can be found in [CHANGELOG.md](CHANGELOG.md).

## Security 🔐

If you discover a security vulnerability, please see our [Security Policy](SECURITY.md).

## License 📝

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.

## Author ✍️

[Salvatore Corvaglia](https://github.com/salvatorecorvaglia)
