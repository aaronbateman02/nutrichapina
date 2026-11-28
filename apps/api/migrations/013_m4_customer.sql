-- 013 M4 customer experience: onboarding intake, pantry, meal completions,
-- reflections. All fictional/test data on staging; no clinical diagnosis fields.
-- Intake: goals/likes/dislikes free text; allergies as structured TEXT[] so the
-- server can screen swaps against recipe allergen flags.
CREATE TABLE client_intake (
  client_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  goals TEXT[] NOT NULL DEFAULT '{}',
  food_likes TEXT[] NOT NULL DEFAULT '{}',
  food_dislikes TEXT[] NOT NULL DEFAULT '{}',
  allergies TEXT[] NOT NULL DEFAULT '{}',
  cultural_prefs TEXT NOT NULL DEFAULT '',
  household_notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Pantry: confirmed on-hand stock subtracted from grocery math. Never negative
-- (enforced in derivation code, not constraint, to keep partial updates simple).
CREATE TABLE client_pantry (
  client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  quantity NUMERIC NOT NULL CHECK (quantity >= 0),
  unit TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, ingredient_id)
);
-- Meal completions: one row per plan cell; unique so repeats are idempotent.
CREATE TABLE meal_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES client_plans(id) ON DELETE CASCADE,
  day INT NOT NULL CHECK (day BETWEEN 1 AND 28),
  slot TEXT NOT NULL CHECK (slot IN ('breakfast','lunch','dinner','snack')),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, plan_id, day, slot)
);
CREATE INDEX ON meal_completions(client_id, plan_id);
-- Weekly reflections: mood + free text. Encouragement only; never scored.
CREATE TABLE habit_reflections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  mood TEXT NOT NULL DEFAULT '' CHECK (mood IN ('','great','good','okay','tough','reset')),
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, week_start)
);
