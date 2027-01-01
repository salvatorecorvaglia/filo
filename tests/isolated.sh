# Sourced from the repository root by the isolated test entry points.
# Keep database roles, images, secrets and volumes separate from development.
export COMPOSE_PROJECT_NAME="filo-test-$(openssl rand -hex 8)"
export COMPOSE_FILE="$PWD/compose.yaml" COMPOSE_DISABLE_ENV_FILE=1
export FILO_IMAGE="$COMPOSE_PROJECT_NAME:local" PGDATABASE=postgres
export DB_PASSWORD="$(openssl rand -hex 32)" APP_DB_PASSWORD="$(openssl rand -hex 32)"
export SETUP_KEY=test
cleanup() {
  status=$?
  if [ "$status" -ne 0 ] && [ -n "${FILO_DIAGNOSTICS:-}" ]; then
    docker compose logs --no-color > "$FILO_DIAGNOSTICS/compose.log" 2>&1 || true
  fi
  docker compose down --volumes
  docker image rm "$FILO_IMAGE"
}
trap cleanup EXIT
docker compose build app
