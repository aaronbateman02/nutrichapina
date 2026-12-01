#!/bin/bash
# M6.5 staging container replacement. Staging only. Never touches prod.
# Restores staging resource caps (M1/ADR-001): site 256MB/0.5 CPU,
# api 512MB/0.5 CPU (postgres keeps its own 1GB cap, untouched).
# Health-gates the replacement; rolls back to :prev images on failure.
# Usage: bash staging-recreate.sh
set -euo pipefail
STAGE=/opt/nutrichapina-staging
NET=nutrichapina-staging-net

replace_one() {
  local name=$1 image=$2 ports=$3 mem=$4 cpus=$5
  shift 5
  docker stop "$name" || true
  docker rm "$name" || true
  # shellcheck disable=SC2086
  docker run -d --name "$name" --network "$NET" --restart unless-stopped \
    --memory="$mem" --cpus="$cpus" -p $ports "$@" "$image"
}

health_gate() {
  local url=$1 want=$2 tries=12
  while [ "$tries" -gt 0 ]; do
    local code
    code=$(curl -s -o /dev/null -w "%{http_code}" "$url" || true)
    if [ "$code" = "$want" ]; then return 0; fi
    tries=$((tries - 1)); sleep 5
  done
  return 1
}

rollback() {
  echo "REPLACE FAILED - rolling back to :prev images"
  bash "$(dirname "$0")/staging-rollback.sh"
  exit 1
}

echo "=== recreate api (512m / 0.5 cpu) ==="
replace_one nutrichapina-api nutrichapina-api:staging "127.0.0.1:8084:8080" "512m" "0.5" \
  -v nutrichapina-uploads:/srv/uploads --env-file "$STAGE/api.env"
echo "=== recreate site (256m / 0.5 cpu) ==="
replace_one nutrichapina-staging nutrichapina-site:staging "127.0.0.1:8083:80" "256m" "0.5"
echo "=== health gates (nginx loopback) ==="
health_gate "http://127.0.0.1:8084/api/v1/me" "401" || rollback
health_gate "http://127.0.0.1:8083/" "200" || rollback
echo "=== staged resource limits ==="
docker inspect nutrichapina-api --format 'api memory={{.HostConfig.Memory}} cpus={{.HostConfig.NanoCpus}}'
docker inspect nutrichapina-staging --format 'site memory={{.HostConfig.Memory}} cpus={{.HostConfig.NanoCpus}}'
docker inspect nutrichapina-postgres --format 'postgres memory={{.HostConfig.Memory}} (untouched)'
echo "REPLACE OK"
