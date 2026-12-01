#!/bin/bash
# M6.5 staging verification: public surface, markers, API walkthrough, cleanup.
set -u
BASE=https://staging.nutrichapina.com
echo "=== public surface ==="
curl -s -o /dev/null -w "landing:%{http_code}\n" $BASE/
curl -s -o /dev/null -w "dashboard:%{http_code}\n" $BASE/dashboard/
curl -s -o /dev/null -w "manage:%{http_code}\n" $BASE/manage/
curl -s -o /dev/null -w "api-me-anon:%{http_code}\n" $BASE/api/v1/me
curl -s -o /dev/null -w "prod:%{http_code}\n" https://nutrichapina.com/
echo "=== served markers ==="
curl -s $BASE/dashboard/app.js | grep -c "srv-week\|productInterest"
curl -s $BASE/manage/app.js | grep -c "ov-goto\|builderTools\|schedToday"
curl -s $BASE/ | grep -c "go:/dashboard"
echo "=== API walkthrough (fictional) ==="
EM="verify.m65.$(date +%s)@example.test"
PW="verify-Pass-123"
REG=$(curl -s -X POST $BASE/api/v1/auth/register -H 'Content-Type: application/json' -d "{\"email\":\"$EM\",\"password\":\"$PW\",\"locale\":\"en\"}")
echo "register: $(echo "$REG" | head -c 120)"
docker exec nutrichapina-postgres psql -U nutri -d nutrichapina -c "UPDATE users SET email_verified_at=now() WHERE email='$EM';" 2>&1 | head -2
JAR=/tmp/vcookies.txt; rm -f $JAR
curl -s -X POST $BASE/api/v1/auth/login -c $JAR -H 'Content-Type: application/json' -d "{\"email\":\"$EM\",\"password\":\"$PW\"}" | head -c 120; echo
echo "me: $(curl -s -b $JAR $BASE/api/v1/me | head -c 200)"
echo "packages: $(curl -s $BASE/api/v1/public/packages | head -c 120)"
echo "groceries-no-plan: $(curl -s -b $JAR "$BASE/api/v1/me/groceries?from_day=1&to_day=7" | head -c 160)"
echo "notes-table: $(docker exec nutrichapina-postgres psql -U nutri -d nutrichapina -tAc "SELECT count(*) FROM consultation_note_revisions;")"
echo "=== cleanup (dependency order) ==="
docker exec nutrichapina-postgres psql -U nutri -d nutrichapina -c "DELETE FROM audit_events WHERE actor_id IN (SELECT id FROM users WHERE email LIKE 'verify.m65.%'); DELETE FROM users WHERE email LIKE 'verify.m65.%';" 2>&1 | head -4
docker exec nutrichapina-postgres psql -U nutri -d nutrichapina -tAc "SELECT count(*) FROM users WHERE email LIKE 'verify.m65.%';"
rm -f $JAR
