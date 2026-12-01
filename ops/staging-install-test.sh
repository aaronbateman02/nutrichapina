#!/bin/bash
# Sync branch files + run the full API suite on the staging host.
# Tests run ONLY against the ephemeral nutrichapina_test database.
# Fails (nonzero exit) if the suite fails. Staging ops DB is untouched.
# Usage: bash staging-install-test.sh
set -euo pipefail
STAGE=/opt/nutrichapina-staging
SRC=/tmp/m65deploy
test -d "$SRC/api" || { echo "missing $SRC/api - push files first"; exit 1; }
cp -a "$SRC/api/src/." "$STAGE/api/src/"
cp -a "$SRC/api/migrations/." "$STAGE/api/migrations/"
cp -a "$SRC/api/tests/." "$STAGE/api/tests/"
cp -a "$SRC/site/." "$STAGE/site/"
find "$STAGE/site" -type d -exec chmod 755 {} +
find "$STAGE/site" -type f -exec chmod 644 {} +
cd "$STAGE/api"
PASS=$(cat "$STAGE/dbpass.txt")
export TEST_DATABASE_URL="postgres://nutri:${PASS}@127.0.0.1:5433/nutrichapina_test"
export JWT_SECRET="test-secret-min-32-chars-xxxxxxxx"
export COOKIE_SECURE=false
export ALLOW_DEBUG_OUTBOX=true
export ALLOW_MOCK_BILLING=true
LOG=/tmp/m65-tests.log
: > "$LOG"
npx vitest run --pool=forks --minWorkers=1 --maxWorkers=1 2>&1 | tee "$LOG" | tail -6
grep -q "Test Files.*failed" "$LOG" && { echo "SUITE FAILED - see $LOG"; exit 1; }
echo "SUITE GREEN"
