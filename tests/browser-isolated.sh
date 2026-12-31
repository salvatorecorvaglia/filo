#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
. ./tests/isolated.sh
export PGDATABASE=filo_browser
export PORT="${FILO_BROWSER_PORT:-38675}"
export PUBLIC_URL="http://localhost:$PORT"
docker compose up --wait --wait-timeout 120 app
result=0
for browser in chromium firefox webkit; do
  echo "Testing $browser"
  BROWSER=$browser pnpm test:browser || result=1
done
exit "$result"
