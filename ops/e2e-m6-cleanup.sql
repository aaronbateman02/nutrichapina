-- M6 E2E cleanup: removes ONLY e2e.m6.* rows. Owner + prior records untouched.
BEGIN;
DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%'));
DELETE FROM conversations WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM consultation_notes WHERE appointment_id IN (SELECT id FROM appointments WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%'));
DELETE FROM notifications WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM appointments WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM credit_holds WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM credit_ledger_entries WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM credit_grants WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM audit_events WHERE actor_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
UPDATE client_profiles SET primary_professional_id=NULL WHERE primary_professional_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM availability_rules WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%'));
DELETE FROM availability_exceptions WHERE provider_id IN (SELECT id FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%'));
DELETE FROM providers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%');
DELETE FROM users WHERE email LIKE 'e2e.m6.%';
COMMIT;
SELECT 'users' AS t, count(*) FROM users WHERE email LIKE 'e2e.m6.%'
UNION ALL SELECT 'threads', count(*) FROM conversations WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m6.%')
UNION ALL SELECT 'notes', count(*) FROM consultation_notes;
