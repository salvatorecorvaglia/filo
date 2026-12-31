#!/bin/sh
set -eu
database="test_$$"
docker compose exec -T db createdb -U postgres "$database"
trap 'docker compose exec -T db dropdb -U postgres "$database"' EXIT
docker compose run --rm --no-deps -e PGDATABASE="$database" migrate
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$database" -e SETUP_KEY=test -e PUBLIC_URL=http://localhost:3000 app sh -ec '
node apps/server/main.ts &
node tests/ready.mjs
node tests/smoke.mjs'
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$database" -e TRUSTED_PROXIES=127.0.0.1 -e PUBLIC_URL=https://filo.test app sh -ec '
node apps/server/main.ts &
node tests/ready.mjs
node tests/security.mjs'
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d "$database" <<'SQL'
do $$ begin
 if not exists(select from security_events where action='session.password')
 or not exists(select from security_events where action='session.revoke')
 then raise exception 'Missing security events'; end if;
end $$;
SQL
