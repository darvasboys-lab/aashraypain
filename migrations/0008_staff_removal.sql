-- Archive staff identities without deleting clinical records or foreign keys.
ALTER TABLE staff_accounts ADD COLUMN removed_at TEXT;
ALTER TABLE staff_accounts ADD COLUMN removed_by TEXT;
