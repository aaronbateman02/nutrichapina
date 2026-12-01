#!/bin/bash
# M6.5 staging build + migrate. Staging only. Fails fast; never touches prod.
# Usage: bash staging-build.sh   (run from the staging host)
set -euo pipefail
STAGE=/opt/nutrichapina-staging
NET=nutrichapina-staging-net
LOG=/tmp/m65-build.log
: > "$LOG"
echo "=== tag current images as rollback backup ==="
docker tag nutrichapina-site:staging nutrichapina-site:prev 2>/dev/null || true
docker tag nutrichapina-api:staging nutrichapina-api:prev 2>/dev/null || true
echo "=== build site image ==="
cd "$STAGE"
docker build -t nutrichapina-site:staging . >>"$LOG" 2>&1
echo "=== build api image ==="
cd "$STAGE/api"
docker build -t nutrichapina-api:staging . >>"$LOG" 2>&1
echo "=== migrate staging DB (new image, one-off) ==="
docker run --rm --network "$NET" --env-file "$STAGE/api.env" nutrichapina-api:staging node dist/migrate.js 2>&1 | tee -a "$LOG"
echo "=== verify latest migration ==="
docker exec nutrichapina-postgres psql -U nutri -d nutrichapina -tAc "SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1;"
echo "BUILD OK (log: $LOG)"
