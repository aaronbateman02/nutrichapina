-- 016 M6.5 onboarding completion + household detail fields (staging).
ALTER TABLE client_intake ADD COLUMN IF NOT EXISTS shared_meals TEXT NOT NULL DEFAULT '';
ALTER TABLE client_intake ADD COLUMN IF NOT EXISTS picky_eaters TEXT NOT NULL DEFAULT '';
ALTER TABLE client_intake ADD COLUMN IF NOT EXISTS meal_prep TEXT NOT NULL DEFAULT '';
ALTER TABLE client_intake ADD COLUMN IF NOT EXISTS consent_version TEXT NOT NULL DEFAULT '';
ALTER TABLE client_intake ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
-- Existing staging rows predate the completion gate; treat them as complete
-- so current test/staging accounts are not forced back into onboarding.
UPDATE client_intake SET completed_at=updated_at WHERE completed_at IS NULL;
