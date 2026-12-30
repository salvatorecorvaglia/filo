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
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$database" -e FILO_TEST_ENDPOINT -e FILO_TEST_MODEL -e FILO_TEST_KEY -e FILO_MASTER_KEY="$(openssl rand -hex 32)" -e PUBLIC_URL=http://localhost:3000 app sh -ec '
node apps/server/main.ts &
server_pid=$!
node tests/ready.mjs
node tests/agents.mjs "$server_pid"
if [ -z "$FILO_TEST_ENDPOINT" ]; then wait "$server_pid"; fi'
