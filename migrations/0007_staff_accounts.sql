-- AASHRAY staff accounts only. Existing records and bed catalogue remain intact.
CREATE TABLE staff_accounts (
 id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('Doctor','Counsellor','OT','HOD')),
 designation TEXT NOT NULL, salt TEXT NOT NULL, pin_hash TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','revoked')),
 created_at TEXT NOT NULL, approved_at TEXT, approved_by TEXT
);
CREATE TABLE staff_sessions (
 token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES staff_accounts(id),
 expires_at INTEGER NOT NULL
);
CREATE INDEX staff_sessions_expiry ON staff_sessions(expires_at);
CREATE TABLE staff_rate_limits (bucket TEXT PRIMARY KEY, window INTEGER NOT NULL, attempts INTEGER NOT NULL);
ALTER TABLE visits ADD COLUMN staff_account_id TEXT REFERENCES staff_accounts(id);
ALTER TABLE admission_registration ADD COLUMN staff_account_id TEXT REFERENCES staff_accounts(id);
