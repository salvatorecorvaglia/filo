#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
. ./tests/isolated.sh
docker compose up --wait --wait-timeout 120 db
sh tests/smoke.sh
sh tests/upgrades.sh
sh tests/recovery.sh schema_v9
sh tests/recovery.sh
