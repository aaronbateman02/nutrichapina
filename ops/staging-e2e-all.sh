#!/bin/bash
# One-time: remove stale fictional rows from earlier failed e2e runs, then
# API suite (with S12), e2e stack up (fixed Host header), full Playwright run.
set -euo pipefail
STAGE=/opt/nutrichapina-staging
echo "=== clean stale e2e rows from failed runs ==="
docker exec nutrichapina-postgres psql -U nutri -d nutrichapina_test -c "
DO \$\$
DECLARE rid text; pat text;
BEGIN
  -- catalog first: slots reference revisions (no cascade), templates cascade slots
  DELETE FROM program_templates WHERE name LIKE 'E2E %';
  FOR rid IN SELECT DISTINCT split_part(email, '.', 2) FROM users WHERE email LIKE 'e2e.%@example.test' LOOP
    pat := 'e2e.' || rid || '.%@example.test';
    DELETE FROM messages WHERE sender_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM conversations WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM consultation_note_revisions WHERE appointment_id IN (SELECT id FROM appointments WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM consultation_note_revisions WHERE author_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM consultation_notes WHERE appointment_id IN (SELECT id FROM appointments WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM consultation_notes WHERE author_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM notifications WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM appointments WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM credit_holds WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM credit_ledger_entries WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM credit_grants WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM entitlements WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM intro_entitlements WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM meal_completions WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM meal_checkins WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM habit_reflections WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM client_pantry WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM client_intake WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM household_preferences WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM client_plan_meals WHERE plan_id IN (SELECT id FROM client_plans WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM client_plans WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM invoices WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM orders WHERE client_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM audit_events WHERE actor_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM consent_events WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM email_verification_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM password_reset_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    UPDATE client_profiles SET primary_professional_id=NULL WHERE primary_professional_id IN (SELECT id FROM users WHERE email LIKE pat);
    UPDATE client_profiles SET primary_professional_id=NULL WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM client_profiles WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM availability_rules WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM availability_exceptions WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM recipe_revisions WHERE recipe_id IN (SELECT id FROM recipes WHERE created_by IN (SELECT id FROM users WHERE email LIKE pat));
    DELETE FROM recipes WHERE created_by IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM ingredients WHERE canonical_name LIKE 'E2E ' || rid || ' %';
    DELETE FROM plan_approval_events WHERE actor_id IN (SELECT id FROM users WHERE email LIKE pat);
    DELETE FROM users WHERE email LIKE pat;
  END LOOP;
END
\$\$;"
docker exec nutrichapina-postgres psql -U nutri -d nutrichapina_test -tAc "SELECT count(*) FROM users WHERE email LIKE 'e2e.%@example.test';"
cp /tmp/m65deploy/api/tests/m65.test.ts $STAGE/api/tests/m65.test.ts
cd $STAGE/api
PASS=$(cat $STAGE/dbpass.txt)
export TEST_DATABASE_URL="postgres://nutri:${PASS}@127.0.0.1:5433/nutrichapina_test"
export JWT_SECRET="test-secret-min-32-chars-xxxxxxxx"
export COOKIE_SECURE=false
export ALLOW_DEBUG_OUTBOX=true
export ALLOW_MOCK_BILLING=true
echo "=== API suite (with S12) ==="
npx vitest run --pool=forks --minWorkers=1 --maxWorkers=1 --reporter=basic 2>&1 | tail -4
echo "=== e2e stack up (fixed Host header) ==="
bash /tmp/staging-e2e-stack.sh up
echo "=== Playwright suite ==="
bash /tmp/staging-e2e-run.sh
