#!/bin/sh
set -eu
file=${1:?Supply a trusted Filo dump file}
db=${2:?Supply a new recovery database name}
case "$db" in ''|*[!a-zA-Z0-9_]*|postgres|template*) echo 'Use a new database name containing letters, digits or underscores.' >&2; exit 1;; esac
[ "${#db}" -le 63 ]
docker compose exec -T db pg_restore --list <"$file" >/dev/null
# createdb deliberately fails if the name exists. Never overwrite a live database.
docker compose exec -T db createdb -U postgres "$db"
docker compose exec -T db pg_restore --single-transaction --exit-on-error --no-owner --no-acl -U postgres -d "$db" <"$file"
docker compose run --rm --no-deps -e PGDATABASE="$db" -e FILO_RECOVERY=1 -e APP_DB_PASSWORD= migrate
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d "$db" <<'SQL'
begin;
delete from sessions;
delete from invites;
update organization set paused=true;
update agents set token_hash=null,token_expires=null,token_last_used=null;
update runs set state='cancelled',lease=null,updated=now() where state in ('queued','working');
commit;
select count(*) as projects from projects;
select count(*) as tasks from tasks;
SQL
printf 'Recovered into %s. Live database selection unchanged. Review before switching.\n' "$db"
