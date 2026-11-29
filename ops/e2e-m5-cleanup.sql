-- M5 E2E cleanup: removes ONLY e2e.m5.* rows + E2E top-up package. Owner + prior records untouched.
BEGIN;
DELETE FROM meal_completions WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM habit_reflections WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM client_pantry WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM client_intake WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM notifications WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM appointments WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM credit_holds WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM credit_ledger_entries WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM credit_grants WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM intro_entitlements WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%'));
DELETE FROM invoices WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM orders WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM audit_events WHERE actor_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
UPDATE client_profiles SET primary_professional_id=NULL WHERE primary_professional_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM availability_rules WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%'));
DELETE FROM availability_exceptions WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%'));
DELETE FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%');
DELETE FROM package_versions WHERE id='aef3cce3-e4e6-4ccb-a538-c8b4f7ece333';
DELETE FROM service_packages WHERE id='465d72e7-8143-449e-970b-9aac69cff663' AND NOT EXISTS (SELECT 1 FROM package_versions WHERE package_id='465d72e7-8143-449e-970b-9aac69cff663');
DELETE FROM users WHERE email LIKE 'e2e.m5.%';
COMMIT;
SELECT 'users' AS t, count(*) FROM users WHERE email LIKE 'e2e.m5.%'
UNION ALL SELECT 'appointments', count(*) FROM appointments WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%')
UNION ALL SELECT 'ledger', count(*) FROM credit_ledger_entries WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m5.%')
UNION ALL SELECT 'topup-pkg', count(*) FROM package_versions WHERE id='aef3cce3-e4e6-4ccb-a538-c8b4f7ece333';
