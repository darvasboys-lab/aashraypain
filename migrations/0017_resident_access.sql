-- Resident access is a separate effective role, with its own approval status.
-- Preserve all existing account/session/clinical foreign keys. The original role/status
-- remain OT/pending for residents, so older Workers cannot authenticate them.
ALTER TABLE staff_accounts ADD COLUMN resident_status TEXT
 CHECK(resident_status IS NULL OR (role='OT' AND status='pending' AND resident_status IN ('pending','approved','revoked')));
