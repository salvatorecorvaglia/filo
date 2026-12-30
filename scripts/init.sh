#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  printf 'PORT=3000\nPUBLIC_URL=http://localhost:3000\n' >.env
fi
for name in DB_PASSWORD APP_DB_PASSWORD FILO_MASTER_KEY SETUP_KEY; do
  if ! grep -Eq "^[[:space:]]*${name}=" .env; then
    value=$(openssl rand -hex 32)
    printf '\n%s=%s\n' "$name" "$value" >>.env
  elif grep -Eq "^[[:space:]]*${name}=[[:space:]]*$" .env; then
    echo "Empty $name in .env. Set a value or remove the empty line." >&2
    exit 1
  fi
done
chmod 600 .env
