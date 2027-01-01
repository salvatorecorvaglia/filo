#!/bin/sh
set -eu
case "${COMPOSE_PROJECT_NAME:-}" in filo-test-*) ;; *) exit 1 ;; esac

# Only run in the disposable baseline cluster, after fresh provisioning.
set -- packages/database/[0-9][0-9][0-9].sql
version=0
while [ "$version" -lt "$#" ]; do
  version=$((version+1))
  db="upgrade_$version"
  docker compose exec -T db createdb -U postgres "$db"
  {
    echo 'create table migrations(version int primary key);'
    i=1
    while [ "$i" -le "$version" ]; do
      cat "$(printf 'packages/database/%03d.sql' "$i")"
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
  docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -v latest="$#" -d "$db" <<'SQL'
select set_config('filo.expected_version', :'latest', false);
do $$ begin
  if current_database()='upgrade_8' and not exists
    (select 1 from sessions where token='legacy' and signed_in_at is null and device is null)
    then raise exception 'Lost or backdated legacy session'; end if;
  if (select array_agg(version order by version) from migrations) is distinct from
    array(select generate_series(1,current_setting('filo.expected_version')::int))
    or not has_table_privilege('filo_runtime','mutation_receipts','INSERT')
    or not has_table_privilege('filo_runtime','security_events','INSERT')
    then raise exception 'Upgrade mismatch'; end if;
end $$;
SQL
done
