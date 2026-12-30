#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  printf 'PORT=3000\nPUBLIC_URL=http://localhost:3000\n' >.env
fi
for name in DB_PASSWORD APP_DB_PASSWORD FILO_MASTER_KEY; do
  if ! grep -Eq "^[[:space:]]*${name}=" .env; then
    value=$(openssl rand -hex 32)
    printf '\n%s=%s\n' "$name" "$value" >>.env
  fi
done
chmod 600 .env
