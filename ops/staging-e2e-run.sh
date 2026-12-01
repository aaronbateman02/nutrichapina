#!/bin/bash
# Run the committed Playwright suite against the isolated e2e stack
# (Findings 4+5). Executes inside a pinned Playwright container with host
# networking so 127.0.0.1 is the staging host itself.
# Required: staging-e2e-stack.sh up has completed successfully, and
# /tmp/m65deploy/e2e holds the committed apps/e2e tree.
# Usage: bash staging-e2e-run.sh [extra playwright args...]
set -euo pipefail
STAGE=/opt/nutrichapina-staging
if ! curl -s -o /dev/null http://127.0.0.1:8093/; then
  echo "e2e stack is not up; run staging-e2e-stack.sh up first"; exit 1
fi
test -d /tmp/m65deploy/e2e/tests || { echo "missing /tmp/m65deploy/e2e (push apps/e2e first)"; exit 1; }
PASS=$(cat $STAGE/dbpass.txt)
RUN_ID="e2e$(date +%s | tail -c 7)"
LOG=/tmp/m65-e2e.log
: > "$LOG"
echo "=== Playwright run ${RUN_ID} (log: ${LOG}) ==="
docker run --rm --network=host \
  -v /tmp/m65deploy/e2e:/e2e \
  -e STAGING_BASE_URL=http://127.0.0.1:8093 \
  -e "E2E_DB_URL=postgres://nutri:${PASS}@127.0.0.1:5433/nutrichapina_test" \
  -e E2E_DB_NAME=nutrichapina_test \
  -e "E2E_RUN_ID=${RUN_ID}" \
  -e CI=1 \
  mcr.microsoft.com/playwright:v1.49.0-noble /bin/bash -c '
    set -euo pipefail
    cd /e2e
    export PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
    ls /ms-playwright 2>/dev/null || npx playwright install chromium
    npm ci --no-audit --no-fund 2>&1 | tail -1
    npx playwright test "$@" 2>&1
  ' -- "$@" 2>&1 | tee "$LOG" | tail -30
echo "=== exit above; full log: $LOG ==="
