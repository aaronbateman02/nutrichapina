#!/bin/bash
# Full remediation pipeline on the staging host:
# sync -> API suite -> build -> migrate -> recreate (caps) -> verify ->
# e2e stack up -> Playwright -> teardown e2e stack.
set -euo pipefail
STAGE=/opt/nutrichapina-staging
SRC=/tmp/m65deploy
echo "=== sync branch files ==="
cp -a $SRC/api/src/. $STAGE/api/src/
cp -a $SRC/api/migrations/. $STAGE/api/migrations/
cp -a $SRC/api/tests/. $STAGE/api/tests/
cp -a $SRC/api/package.json $SRC/api/package-lock.json $SRC/api/tsconfig.json $STAGE/api/
cp -a $SRC/site/. $STAGE/site/
find $STAGE/site -type d -exec chmod 755 {} +
find $STAGE/site -type f -exec chmod 644 {} +
cd $STAGE/api
PASS=$(cat $STAGE/dbpass.txt)
export TEST_DATABASE_URL="postgres://nutri:${PASS}@127.0.0.1:5433/nutrichapina_test"
export JWT_SECRET="test-secret-min-32-chars-xxxxxxxx"
export COOKIE_SECURE=false
export ALLOW_DEBUG_OUTBOX=true
export ALLOW_MOCK_BILLING=true
echo "=== API suite (gate; full log: /tmp/api-suite.log) ==="
npx vitest run --pool=forks --minWorkers=1 --maxWorkers=1 --reporter=basic 2>&1 | tee /tmp/api-suite.log | tail -5
echo "=== build + migrate + recreate ==="
bash /tmp/staging-build.sh
bash /tmp/staging-recreate.sh
echo "=== verify staging ==="
bash /tmp/staging-verify.sh
echo "=== e2e stack + Playwright ==="
bash /tmp/staging-e2e-stack.sh up
bash /tmp/staging-e2e-run.sh
echo "=== e2e stack down ==="
bash /tmp/staging-e2e-stack.sh down
echo "PIPELINE DONE"
