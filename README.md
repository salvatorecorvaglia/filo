# Filo

**The thread that ties work together**

**Filo** is a self-hosted project board for teams to organize work, plan sprints, and refine tasks together.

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

Set `PGDATABASE` before the first startup to use a custom database name. Changing it later does not create or rename a database on an existing volume.

## Local development

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) (use `127.0.0.1`, not `localhost`) and follow the setup steps above using the setup key from `.env.dev`. Vite reloads the frontend and proxies API and WebSocket requests to Fastify. The development database has its own persistent volume.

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
