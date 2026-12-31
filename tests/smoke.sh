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
 if not exists(select from security_events where action='member.Viewer.removed')
 or not exists(select from security_events where action='invite.revoked.Admin')
 or not exists(select from security_events where action='session.password')
 or not exists(select from security_events where action='session.revoke')
 then raise exception 'Missing security events'; end if;
end $$;
SQL

# Restore only inside the disposable baseline cluster.
case "${COMPOSE_PROJECT_NAME:-}" in
  filo-test-*)
    restored="restore_$$"
    docker compose exec -T db createdb -U postgres "$restored"
    docker compose exec -T db pg_dump -U postgres -Fc "$database" |
      docker compose exec -T db pg_restore --exit-on-error --single-transaction --no-owner --no-acl -U postgres -d "$restored"
    docker compose run --rm --no-deps -e PGDATABASE="$restored" migrate
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d "$restored" <<'SQL'
do $$ begin
  if not exists(select from tasks) or not exists(select from security_events where action='invite.revoked.Admin')
    or not has_column_privilege('filo_runtime','memberships','role','UPDATE')
    or has_column_privilege('filo_runtime','memberships','account','UPDATE')
    then raise exception 'Restored data or grants mismatch'; end if;
end $$;
SQL
    docker compose exec -T db dropdb -U postgres "$restored"
    echo "Restore drill passed"
    ;;
esac
