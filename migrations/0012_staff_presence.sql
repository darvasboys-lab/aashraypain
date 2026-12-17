-- Add the latest visible-app check-in to existing staff sessions; no patient changes.
ALTER TABLE staff_sessions ADD COLUMN last_seen_at INTEGER NOT NULL DEFAULT 0;
CREATE INDEX staff_sessions_presence ON staff_sessions(account_id, last_seen_at, expires_at);
