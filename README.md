# Filo

Filo is a self-hosted project board for teams that plan work in sprints. Track tasks on a shared board, customize workflow transitions and work-in-progress limits, and discuss changes in task comments. The interface is available in English and Italian.

Optional agents can refine tasks, draft Given/When/Then scenarios, and propose sprint plans for human review. You can use the board and plan sprints without connecting a model provider.

## Quick start

Install Docker with Compose v2, a POSIX shell, and OpenSSL. From the repository root, run:

```sh
sh scripts/init.sh
docker compose up -d --build
docker compose ps -a
```

The initialization script creates `.env` and fills in missing secrets. Compose starts PostgreSQL 17, runs migrations, then starts the app. Expect the `migrate` container to exit with code 0. Once `app` is healthy, open [http://localhost:3000](http://localhost:3000).

1. Run `grep '^SETUP_KEY=' .env` in a private terminal. Copy only the value after the equals sign into **Setup key**.
2. Enter your organization and first project names.
3. Enter your name, email, and a password of at least 12 characters. Select **Create workspace**.

If startup fails, check `docker compose logs migrate app`. You can also check readiness with `curl -fsS http://localhost:3000/ready`.

## Upgrade to schema version 9

Before upgrading, run `sh scripts/backup.sh` and preserve the matching private `.env`. Run `docker compose up -d --build` and verify that `/ready` returns HTTP 200 with `"version":9`. Startup and readiness require a complete migration history from 001 through 009.

Historical migration numbers are fixed. If a previous upgrade failed because 009.sql was missing, the migration transaction rolled back. Retry with this build. If you manually renumbered migrations or changed the migration table, restore a verified pre-change backup into a separate database before upgrading.

For rollback, use the previous working build with a separate restored copy of the pre-upgrade dump. Keep the upgraded database intact.

## Configure access

Compose binds to `127.0.0.1` and stores PostgreSQL data in a named volume. See [.env.example](.env.example) for all settings.

- **Local port** — To use port 8080, set both `PORT=8080` and `PUBLIC_URL=http://localhost:8080` in `.env`.
- **HTTPS** — Run a reverse proxy on the host using the [example Caddyfile](deploy/Caddyfile). Replace the domain, set `PUBLIC_URL` to the external HTTPS origin, and list only trusted proxy addresses or CIDRs in `TRUSTED_PROXIES`.

Run `docker compose up -d` after changing settings.

## Connect a model provider

In **Agents**, enter an OpenAI-compatible base URL, a model name, and an API key if required. Filo appends `/chat/completions` to the base URL. Select **Save provider**, then **Test saved connection**.

Use HTTPS for hosted models. For a local HTTP provider, add its exact origin to `HTTP_PROVIDER_ORIGINS` in `.env` and recreate the app with `docker compose up -d`. The provider must be reachable from the app container.

**What leaves the workspace?** Task runs send the card text and four latest comments to the provider. Planning runs send sprint details and task summaries. Review the provider's data handling before enabling agents on sensitive projects.

## Back up and restore

Keep a secure copy of `.env` separate from database dumps. **Preserve the original `FILO_MASTER_KEY`** across upgrades and restores. Filo needs it to decrypt saved provider keys.

With the stack running, create a dump of the active database:

```sh
sh scripts/backup.sh
```

The script prints the dump path under `backups/`. To test recovery, pass a trusted dump path and an unused database name:

```sh
sh scripts/restore.sh backups/your-backup.dump filo_recovery
```

The script restores into a new database and leaves the live database selected. In the recovered copy, it clears sessions and invitations, invalidates agent tokens, cancels pending and running jobs, and pauses agents.

Verify the recovered data before switching. To activate the copy, set `PGDATABASE=filo_recovery` in `.env` and run `docker compose up -d`. Sign in again, replace any external agent tokens, and resume agents when ready.

## Development

Use Node.js 24 and pnpm 12.31.0. From the repository root, run:

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm test:coverage
```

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
