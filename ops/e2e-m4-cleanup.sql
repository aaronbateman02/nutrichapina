-- M4 E2E cleanup: removes ONLY e2e.m4.* / E2E rows. Owner + prior records untouched.
BEGIN;
DELETE FROM meal_completions WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM habit_reflections WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM client_pantry WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM client_intake WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM client_plan_meals WHERE plan_id IN (SELECT id FROM client_plans WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%'));
DELETE FROM plan_approval_events WHERE plan_id IN (SELECT id FROM client_plans WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%'));
DELETE FROM client_plans WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM entitlements WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM credit_ledger_entries WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM credit_grants WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM intro_entitlements WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%'));
DELETE FROM invoices WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM orders WHERE client_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM audit_events WHERE actor_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
UPDATE client_profiles SET primary_professional_id=NULL WHERE primary_professional_id IN (SELECT id FROM users WHERE email LIKE 'e2e.m4.%');
DELETE FROM program_day_slots WHERE program_version_id IN (SELECT id FROM program_versions WHERE template_id IN (SELECT id FROM program_templates WHERE name='E2E 7-day'));
DELETE FROM program_versions WHERE template_id IN (SELECT id FROM program_templates WHERE name='E2E 7-day');
DELETE FROM program_templates WHERE name='E2E 7-day';
DELETE FROM recipe_ingredients WHERE revision_id IN (SELECT id FROM recipe_revisions WHERE recipe_id IN (SELECT id FROM recipes WHERE slug LIKE 'e2e-%'));
DELETE FROM recipe_contents WHERE revision_id IN (SELECT id FROM recipe_revisions WHERE recipe_id IN (SELECT id FROM recipes WHERE slug LIKE 'e2e-%'));
DELETE FROM recipe_revisions WHERE recipe_id IN (SELECT id FROM recipes WHERE slug LIKE 'e2e-%');
DELETE FROM recipes WHERE slug LIKE 'e2e-%';
DELETE FROM ingredient_unit_conversions WHERE ingredient_id IN (SELECT id FROM ingredients WHERE canonical_name LIKE 'E2E %');
DELETE FROM ingredient_translations WHERE ingredient_id IN (SELECT id FROM ingredients WHERE canonical_name LIKE 'E2E %');
DELETE FROM ingredients WHERE canonical_name LIKE 'E2E %';
DELETE FROM users WHERE email LIKE 'e2e.m4.%';
COMMIT;
SELECT 'users' AS t, count(*) FROM users WHERE email LIKE 'e2e.m4.%'
UNION ALL SELECT 'recipes', count(*) FROM recipes WHERE slug LIKE 'e2e-%'
UNION ALL SELECT 'ingredients', count(*) FROM ingredients WHERE canonical_name LIKE 'E2E %'
UNION ALL SELECT 'programs', count(*) FROM program_templates WHERE name='E2E 7-day';
