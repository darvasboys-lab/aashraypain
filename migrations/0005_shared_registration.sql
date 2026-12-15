-- AASHRAY registration provenance. No changes to PEWS or existing clinical assessment records.
CREATE TABLE admission_registration (
 admission_id TEXT PRIMARY KEY REFERENCES admissions(id),
 staff_role TEXT NOT NULL CHECK(staff_role IN ('Doctor','Counsellor','OT','HOD')),
 staff_name TEXT NOT NULL, designation TEXT NOT NULL, registered_at TEXT NOT NULL
);
CREATE TRIGGER registration_no_update BEFORE UPDATE ON admission_registration
BEGIN SELECT RAISE(ABORT,'Registration provenance cannot be modified'); END;
CREATE TRIGGER registration_no_delete BEFORE DELETE ON admission_registration
BEGIN SELECT RAISE(ABORT,'Registration provenance cannot be deleted'); END;
-- A CR suffix is not a globally unique identifier. Avoid silently creating a second active
-- admission with the same name and suffix. Manual review is required if two children share both.
CREATE TRIGGER registration_duplicate_active BEFORE INSERT ON admissions
WHEN NEW.discharged_at IS NULL AND EXISTS (
 SELECT 1 FROM admissions a JOIN patients existing ON existing.id=a.patient_id
 JOIN patients incoming ON incoming.id=NEW.patient_id
 WHERE a.discharged_at IS NULL AND existing.name=incoming.name COLLATE NOCASE
 AND existing.cr_last4=incoming.cr_last4
)
BEGIN SELECT RAISE(ABORT,'Matching active patient already registered'); END;
