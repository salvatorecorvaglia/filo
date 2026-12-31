#!/bin/sh
set -eu
source_db="release_source_$$"
restored="release_restored_$$"
tmp=$(mktemp -d)
docker compose exec -T db createdb -U postgres ${1:+-T "$1"} "$source_db"
cleanup() {
  docker compose exec -T db dropdb -U postgres "$source_db"
  if [ "${verified:-}" = yes ]; then docker compose exec -T db dropdb -U postgres "$restored"; fi
  if [ -n "${dump:-}" ]; then unlink "$dump"; fi
  rmdir "$tmp"
}
trap cleanup EXIT
if [ -z "${1:-}" ]; then
  docker compose run --rm --no-deps -e PGDATABASE="$source_db" migrate
fi
docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d "$source_db" <<'SQL'
insert into organization(id,name) values(1,'Restore drill');
insert into accounts(email,name,password,role) values('owner@example.org','Reviewer','disabled','Owner');
insert into projects(name,counter) values('Recovery',200);
insert into agents(id,project,name,specialty,instructions,mode,trigger_mode,token_hash)
select a.id,p.id,'Test','QA','Test','External','Manual','old-token' from accounts a cross join projects p;
insert into tasks(project,num,title,status,position,description,priority,labels)
select id,n,'Task '||n,'Ready',n,'Example description','Medium','' from projects cross join generate_series(1,200) n;
insert into activity(project,num,actor,kind,body)
select project,num,id,'comment',repeat('Review '||n||' ',12) from tasks cross join accounts cross join generate_series(1,20) n;
insert into sessions(token,account) select 'old-session',id from accounts;
insert into invites(token,project,role) select 'old-invite',id,'Member' from projects;
SQL
dump=$(BACKUP_DIR="$tmp" sh scripts/backup.sh "$source_db")
role_state() {
  docker compose exec -T db psql -U postgres -Atc "select xmin from pg_authid where rolname='filo_runtime'"
}
before=$(role_state)
sh scripts/restore.sh "$dump" "$restored"
[ "$before" = "$(role_state)" ]
verified=yes
docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -d "$restored" <<'SQL'
do $$ begin
 if not exists(select from agents where name='Test' and token_hash is null)
 or not exists(select from accounts where email='owner@example.org')
 or (select count(*) from tasks)<>200 or (select count(*) from activity)<>4000
 or exists(select from sessions) or exists(select from invites)
 or not exists(select from organization where paused) then raise exception 'Restore mismatch';end if;
 if has_table_privilege('filo_runtime','activity','delete') or has_table_privilege('filo_runtime','security_events','update') then raise exception 'Excessive privileges';end if;
 if exists(select from pg_roles where rolname='filo_runtime' and (rolsuper or rolcreatedb or rolcreaterole)) then raise exception 'Unexpected runtime rights';end if;
end $$;
SQL
docker compose run --rm --no-deps -v "$PWD/tests:/app/tests:ro" -e PGDATABASE="$restored" -e PUBLIC_URL=http://localhost:3000 app sh -ec '
node apps/server/main.ts &
node tests/ready.mjs
node tests/performance.mjs
node tests/concurrency.mjs
node tests/snapshot-scale.mjs'
