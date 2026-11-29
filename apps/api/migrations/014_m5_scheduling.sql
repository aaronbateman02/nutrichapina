-- 014 M5 consultations: availability, appointment holds/lifecycle, notifications.
-- Staging only. No real calendar, no SMS, no SMTP (rows are the outbox).
ALTER TABLE providers ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'America/Chicago';
ALTER TABLE providers ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '';

-- Weekly availability rules per provider. Slot math happens in code; the DB
-- stores the human-edited rules. External calendars plug in later (adapter).
CREATE TABLE availability_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  weekday INT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min INT NOT NULL CHECK (start_min >= 0 AND start_min < 1440),
  end_min INT NOT NULL CHECK (end_min > 0 AND end_min <= 1440),
  slot_minutes INT NOT NULL DEFAULT 30 CHECK (slot_minutes IN (15, 20, 30, 60, 90)),
  buffer_min INT NOT NULL DEFAULT 0 CHECK (buffer_min >= 0 AND buffer_min <= 60),
  valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to DATE,
  CHECK (end_min > start_min),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX ON availability_rules(provider_id, weekday);

-- Dated exceptions: blocked days / personal time off (kind='blocked'), or
-- one-off open windows (kind='open' with explicit minutes).
CREATE TABLE availability_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('blocked', 'open')),
  start_min INT CHECK (start_min IS NULL OR (start_min >= 0 AND start_min < 1440)),
  end_min INT CHECK (end_min IS NULL OR (end_min > 0 AND end_min <= 1440)),
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (provider_id, day, kind, start_min, end_min)
);
CREATE INDEX ON availability_exceptions(provider_id, day);

-- Appointment lifecycle columns. Status machine enforced in code:
-- requested -> confirmed -> completed, plus canceled / no_show.
-- kind reuses the existing column ('paid' default, 'intro' for the free intro).
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS hold_id UUID REFERENCES credit_holds(id) ON DELETE SET NULL;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS rescheduled_from UUID REFERENCES appointments(id) ON DELETE SET NULL;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancel_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
CREATE INDEX ON appointments(provider_id, start_utc);

-- Staging notification outbox (rows ARE the delivery record until production
-- email is authorized; EN/ES templates live in code).
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'es')),
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications(client_id, created_at);
