#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# Keep database roles, images, secrets and volumes separate from development.
export COMPOSE_PROJECT_NAME="filo-test-$(openssl rand -hex 8)"
export COMPOSE_FILE="$PWD/compose.yaml" COMPOSE_DISABLE_ENV_FILE=1
export FILO_IMAGE="$COMPOSE_PROJECT_NAME:local" PGDATABASE=postgres
export DB_PASSWORD="$(openssl rand -hex 32)" APP_DB_PASSWORD="$(openssl rand -hex 32)"
export FILO_MASTER_KEY="$(openssl rand -hex 32)" SETUP_KEY=test
trap 'docker compose down --volumes; docker image rm "$FILO_IMAGE"' EXIT
docker compose build app
docker compose up --wait --wait-timeout 120 db
sh tests/smoke.sh
sh tests/recovery.sh
