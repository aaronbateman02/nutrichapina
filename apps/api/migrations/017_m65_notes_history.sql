-- 017 M6.5 consultation-note revision history (staging).
-- Every staff notes PUT appends a row capturing the pre-change snapshot plus
-- the transition action (draft_saved | shared | unshared), so un-sharing can
-- never silently erase history. Customer summaries still only read the live
-- row where shared_at IS NOT NULL.
CREATE TABLE IF NOT EXISTS consultation_note_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  summary TEXT NOT NULL DEFAULT '',
  goals TEXT[] NOT NULL DEFAULT '{}',
  private_notes TEXT NOT NULL DEFAULT '',
  author_id UUID REFERENCES users(id),
  shared_at TIMESTAMPTZ,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_note_revisions_appt ON consultation_note_revisions(appointment_id, created_at);
