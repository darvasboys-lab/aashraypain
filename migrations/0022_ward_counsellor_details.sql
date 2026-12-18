-- Optional structured ward counselling details, separately from the named OPD export.
CREATE TABLE ward_counsellor_details (
 visit_id TEXT PRIMARY KEY REFERENCES visits(id) ON DELETE CASCADE,
 parent_name TEXT NOT NULL CHECK(length(parent_name)<=150),
 diagnosis TEXT NOT NULL CHECK(length(diagnosis)<=250),
 instrument TEXT NOT NULL CHECK(length(instrument)<=100),
 score REAL CHECK(score IS NULL OR (abs(score)<=100000 AND length(trim(instrument))>0)),
 CHECK(length(parent_name)>0 OR length(diagnosis)>0 OR length(instrument)>0 OR score IS NOT NULL)
);
CREATE TRIGGER ward_counsellor_details_guard BEFORE INSERT ON ward_counsellor_details
WHEN NOT EXISTS (
 SELECT 1 FROM visits v JOIN admissions a ON a.id=v.admission_id
 WHERE v.id=NEW.visit_id AND v.role='Counsellor' AND v.state='Completed' AND a.ward<>'OPD'
)
BEGIN SELECT RAISE(ABORT,'Ward counselling details require a completed ward counselling visit'); END;
CREATE TRIGGER ward_counsellor_details_no_update BEFORE UPDATE ON ward_counsellor_details
BEGIN SELECT RAISE(ABORT,'Ward counselling details are immutable'); END;
CREATE TRIGGER ward_counsellor_details_no_delete BEFORE DELETE ON ward_counsellor_details
WHEN EXISTS (SELECT 1 FROM visits v WHERE v.id=OLD.visit_id)
 AND NOT EXISTS (SELECT 1 FROM visits v JOIN patient_purge_requests r ON r.admission_id=v.admission_id WHERE v.id=OLD.visit_id)
BEGIN SELECT RAISE(ABORT,'Ward counselling details cannot be deleted'); END;
