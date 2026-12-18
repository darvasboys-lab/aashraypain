-- Requests contain only staff provenance and timestamps, never patient details.
CREATE TABLE opd_manual_sync_requests (
 id TEXT PRIMARY KEY,
 requested_by TEXT NOT NULL REFERENCES staff_accounts(id),
 requested_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>requested_at),
 completed_at INTEGER,
 expired_at INTEGER,
 CHECK(completed_at IS NULL OR expired_at IS NULL)
);
CREATE UNIQUE INDEX opd_manual_sync_one_pending ON opd_manual_sync_requests((1))
 WHERE completed_at IS NULL AND expired_at IS NULL;
CREATE INDEX opd_manual_sync_recent ON opd_manual_sync_requests(requested_at DESC,id DESC);
