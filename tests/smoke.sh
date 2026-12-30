#!/bin/sh
set -eu
if [ "${1:-}" = "--provider" ]; then
  : "${FILO_TEST_ENDPOINT:?Provide the test endpoint}"
  : "${FILO_TEST_MODEL:?Provide the test model name}"
else
  export FILO_TEST_ENDPOINT='' FILO_TEST_KEY='' FILO_TEST_MODEL=''
fi
database="test_$$"
docker compose exec -T db createdb -U postgres "$database"
trap 'docker compose exec -T db dropdb -U postgres "$database"' EXIT
docker compose run --rm --no-deps -e PGDATABASE="$database" migrate
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$database" -e SETUP_KEY=test -e PUBLIC_URL=http://localhost:3000 app sh -ec '
node apps/server/main.ts &
node tests/ready.mjs
node tests/smoke.mjs'
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$database" -e HTTP_PROVIDER_ORIGINS="http://127.0.0.1:5555,http://localhost:5555${HTTP_PROVIDER_ORIGINS:+,$HTTP_PROVIDER_ORIGINS}" -e AGENT_TOKEN_DAYS=30 -e FILO_TEST_ENDPOINT -e FILO_TEST_MODEL -e FILO_TEST_KEY -e FILO_MASTER_KEY="$(openssl rand -hex 32)" -e PUBLIC_URL=http://localhost:3000 app sh -ec '
node apps/server/main.ts &
server_pid=$!
node tests/ready.mjs
node tests/agents.mjs "$server_pid"
if [ -z "$FILO_TEST_ENDPOINT" ]; then wait "$server_pid"; fi'
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$database" -e TRUSTED_PROXIES=127.0.0.1 -e PUBLIC_URL=https://filo.test app sh -ec '
node apps/server/main.ts &
node tests/ready.mjs
node tests/security.mjs'
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d "$database" <<'SQL'
do $$ begin
 if not exists(select from security_events where action='session.password')
 or not exists(select from security_events where action='token.revoke')
 or not exists(select from security_events where action='provider.configure')
 then raise exception 'Missing security events'; end if;
end $$;
SQL
