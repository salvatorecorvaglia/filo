#!/bin/sh
set -eu
case "${COMPOSE_PROJECT_NAME:-}" in filo-test-*) ;; *) exit 1 ;; esac

db="test_load_$$"
docker compose exec -T db createdb -U postgres ${1:+-T "$1"} "$db"
cleanup() {
  docker compose exec -T db dropdb -U postgres "$db"
}
trap cleanup EXIT
if [ -z "${1:-}" ]; then
  docker compose run --rm --no-deps -e PGDATABASE="$db" migrate
fi
docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d "$db" <<'SQL'
insert into organization(id,name) values(1,'Load test');
insert into accounts(email,name,password,role) values('owner@example.org','Reviewer','disabled','Owner');
insert into projects(name,counter) values('Performance',200);
insert into agents(id,project,name,specialty,instructions,mode,trigger_mode)
select a.id,p.id,'Test','QA','Test','External','Manual' from accounts a cross join projects p;
insert into tasks(project,num,title,status,position,description,priority,labels)
select id,n,'Task '||n,'Ready',n,'Example description','Medium','' from projects cross join generate_series(1,200) n;
insert into activity(project,num,actor,kind,body)
select project,num,id,'comment',repeat('Review '||n||' ',12) from tasks cross join accounts cross join generate_series(1,20) n;
SQL
if [ -n "${1:-}" ]; then
  docker compose run --rm --no-deps -e PGDATABASE="$db" migrate
fi
docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d "$db" <<'SQL'
do $$ begin
 if has_table_privilege('filo_runtime','activity','delete') or has_table_privilege('filo_runtime','security_events','update') then raise exception 'Excessive privileges';end if;
 if exists(select from pg_roles where rolname='filo_runtime' and (rolsuper or rolcreatedb or rolcreaterole)) then raise exception 'Unexpected runtime rights';end if;
end $$;
SQL
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$db" -e PUBLIC_URL=http://localhost:3000 app sh -ec '
node apps/server/main.ts &
node tests/ready.mjs
node tests/performance.mjs
node tests/concurrency.mjs
node tests/snapshot-scale.mjs'
