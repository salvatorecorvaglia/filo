# Filo

**When humans and agents build together**

**Filo** is a self-hosted project board where people and AI agents plan sprints and refine tasks together. An agent can turn a rough idea into subtasks, draft Given/When/Then scenarios, or propose a sprint plan. Your team reviews the proposals and decides what goes on the board.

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

## Local development

With Node.js 24, pnpm 12, Docker Compose v2 and OpenSSL installed, run:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) and follow the setup steps above. Vite reloads the frontend and proxies API and WebSocket requests to Fastify. The development database has its own persistent volume. See [development setup](CONTRIBUTING.md#development-setup) for ports and shutdown.

## Connect a model provider

In **Agents**, enter an OpenAI-compatible base URL, a model name, and an API key if required. Filo appends `/chat/completions` to the base URL. Select **Save provider**, then **Test saved connection**.

Use HTTPS for hosted models. For a local HTTP provider, add its exact origin to `HTTP_PROVIDER_ORIGINS` in `.env` and recreate the app with `docker compose up -d`. The provider must be reachable from the app container.

**What leaves the workspace?** Task runs send the card text and four latest comments to the provider. Planning runs send sprint details and task summaries. Review the provider's data handling before enabling agents on sensitive projects.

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
