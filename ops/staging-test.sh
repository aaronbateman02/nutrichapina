#!/bin/bash
STAGE=/opt/nutrichapina-staging
SRC=/tmp/m65deploy
cp -a $SRC/api/tests/. $STAGE/api/tests/
cd $STAGE/api
PASS=$(cat $STAGE/dbpass.txt)
export TEST_DATABASE_URL="postgres://nutri:${PASS}@127.0.0.1:5433/nutrichapina_test"
export JWT_SECRET="test-secret-min-32-chars-xxxxxxxx"
export COOKIE_SECURE=false
export ALLOW_DEBUG_OUTBOX=true
export ALLOW_MOCK_BILLING=true
npx vitest run --pool=forks --minWorkers=1 --maxWorkers=1 2>&1 | tail -6
