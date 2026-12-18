-- Verified OPD patient roster receipt. No duplicated name or diagnosis in receipt metadata.
CREATE TABLE opd_patient_list_receipts (
 admission_id TEXT PRIMARY KEY REFERENCES admissions(id) ON DELETE CASCADE,
 snapshot_version TEXT NOT NULL,
 digest TEXT NOT NULL CHECK(length(digest)=64),
 exported_at TEXT NOT NULL
);
