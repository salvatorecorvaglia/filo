#!/bin/sh
set -eu
case "${COMPOSE_PROJECT_NAME:-}" in filo-test-*) ;; *) exit 1 ;; esac

# Only run in the disposable baseline cluster, after fresh provisioning.
for version in 1 2 3 4 5 6 7 8 9; do
  db="upgrade_$version"
  docker compose exec -T db createdb -U postgres "$db"
  {
    echo 'create table migrations(version int primary key);'
    i=1
    while [ "$i" -le "$version" ]; do
      cat "packages/database/00$i.sql"
      echo "insert into migrations values ($i);"
      i=$((i+1))
    done
  } | docker compose exec -T db psql -q -U postgres -v ON_ERROR_STOP=1 -d "$db"
  if [ "$version" = 5 ]; then
    docker compose exec -T db createdb -U postgres -T "$db" schema_v5
  fi
  if [ "$version" = 8 ]; then
    docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d "$db" <<'SQL'
insert into accounts(email,name,password,role) values('legacy@example.org','Legacy','unused','Member');
insert into sessions(token,account) select 'legacy',id from accounts;
SQL
  fi
  docker compose run --rm --no-deps -e PGDATABASE="$db" migrate
  docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d "$db" <<'SQL'
do $$ begin
  if current_database()='upgrade_8' and not exists
    (select 1 from sessions where token='legacy' and signed_in_at is null and device is null)
    then raise exception 'Lost or backdated legacy session'; end if;
  if (select array_agg(version order by version) from migrations) is distinct from array[1,2,3,4,5,6,7,8,9]
    or not has_table_privilege('filo_runtime','security_events','INSERT')
    then raise exception 'Upgrade mismatch'; end if;
end $$;
SQL
done
