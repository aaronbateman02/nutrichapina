-- 015 M6 guided messaging + consultation notes (staging only).
-- D08 scaffold: product-support messaging fully two-way; nutrition Q&A is
-- submit-and-wait (no open chat) with a small open-thread quota.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS topic TEXT NOT NULL DEFAULT '';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
DO $$ BEGIN
  ALTER TABLE conversations ADD CONSTRAINT conversations_kind_check CHECK (kind IN ('support','question'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE conversations ADD CONSTRAINT conversations_status_check CHECK (status IN ('open','answered','closed','needs_consultation'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS conversations_client_kind_status ON conversations(client_id, kind, status);

-- Staff-authored visit record. summary+goals go to the customer only once
-- shared_at is set (draft otherwise); private_notes never leave staff.
CREATE TABLE consultation_notes (
  appointment_id UUID PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
  summary TEXT NOT NULL DEFAULT '',
  goals TEXT[] NOT NULL DEFAULT '{}',
  private_notes TEXT NOT NULL DEFAULT '',
  author_id UUID REFERENCES users(id),
  shared_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
