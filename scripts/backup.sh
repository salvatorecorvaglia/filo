#!/bin/sh
set -eu
umask 077
db=${1:-$(docker compose exec -T app printenv PGDATABASE)}
case "$db" in ''|*[!a-zA-Z0-9_]*) echo 'Specify the source database name.' >&2; exit 1;; esac
dir=${BACKUP_DIR:-backups}
mkdir -p "$dir"
file="$dir/filo-$db-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
trap 'if [ -f "$file.part" ]; then unlink "$file.part"; fi' EXIT
docker compose exec -T db pg_dump -U postgres -Fc --no-owner --no-acl "$db" >"$file.part"
docker compose exec -T db pg_restore --list <"$file.part" >/dev/null
mv "$file.part" "$file"
printf '%s\n' "$file"
