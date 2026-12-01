#!/bin/bash
set -u
STAGE=/opt/nutrichapina-staging
SRC=/tmp/m65deploy
echo "=== backup current ==="
rm -rf /tmp/m65rollback
mkdir -p /tmp/m65rollback
cp -a $STAGE/api/src /tmp/m65rollback/api-src
cp -a $STAGE/api/migrations /tmp/m65rollback/api-migrations
cp -a $STAGE/api/tests /tmp/m65rollback/api-tests
cp -a $STAGE/site /tmp/m65rollback/site
echo "=== install new files ==="
cp -a $SRC/api/src/. $STAGE/api/src/
cp -a $SRC/api/migrations/. $STAGE/api/migrations/
cp -a $SRC/api/tests/. $STAGE/api/tests/
cp -a $SRC/api/public/. $STAGE/api/public/ 2>/dev/null || true
cp $SRC/api/package.json $SRC/api/package-lock.json $SRC/api/tsconfig.json $STAGE/api/
cp -a $SRC/api/src/. $STAGE/api_src/apps/api/src/
cp -a $SRC/api/migrations/. $STAGE/api_src/apps/api/migrations/
cp -a $SRC/api/tests/. $STAGE/api_src/apps/api/tests/
cp -a $SRC/site/. $STAGE/site/
echo "=== sync check ==="
grep -c "ov-goto" $STAGE/site/manage/app.js
grep -c "consultation_note_revisions" $STAGE/api/migrations/017_m65_notes_history.sql
echo "=== API test suite (test DB only) ==="
cd $STAGE/api
PASS=$(cat $STAGE/dbpass.txt)
export TEST_DATABASE_URL="postgres://nutri:${PASS}@127.0.0.1:5433/nutrichapina_test"
export JWT_SECRET="test-secret-min-32-chars-xxxxxxxx"
export COOKIE_SECURE=false
export ALLOW_DEBUG_OUTBOX=true
export ALLOW_MOCK_BILLING=true
npx vitest run --pool=forks --minWorkers=1 --maxWorkers=1 2>&1 | tail -12
