#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
case "${1:-}" in
  "") file=.env ;;
  --dev) file=.env.dev ;;
  *) echo "Usage: sh scripts/init.sh [--dev]" >&2; exit 1 ;;
esac
if [ ! -f "$file" ]; then
  printf 'PORT=3000\nPUBLIC_URL=http://localhost:3000\n' >"$file"
fi
for name in DB_PASSWORD APP_DB_PASSWORD SETUP_KEY; do
  if ! grep -Eq "^[[:space:]]*${name}=" "$file"; then
    value=$(openssl rand -hex 32)
    printf '\n%s=%s\n' "$name" "$value" >>"$file"
  elif grep -Eq "^[[:space:]]*${name}=[[:space:]]*$" "$file"; then
    echo "Empty $name in $file. Set a value or remove the empty line." >&2
    exit 1
  fi
done
chmod 600 "$file"
