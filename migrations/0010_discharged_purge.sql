-- Authorized HOD purge of a single discharged admission. All changes run in one INSERT statement.
-- Never use for routine discharge. No patient identifiers retained in the administrative purge log.
CREATE TABLE patient_purge_requests (
 admission_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES staff_accounts(id),
 cr_last4 TEXT NOT NULL, at TEXT NOT NULL, patient_id TEXT NOT NULL
);
CREATE TABLE patient_purge_log (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES staff_accounts(id),
 at TEXT NOT NULL, visit_count INTEGER NOT NULL CHECK(visit_count>=0)
);
CREATE TRIGGER purge_log_no_update BEFORE UPDATE ON patient_purge_log BEGIN SELECT RAISE(ABORT,'Purge log is immutable'); END;
CREATE TRIGGER purge_log_no_delete BEFORE DELETE ON patient_purge_log BEGIN SELECT RAISE(ABORT,'Purge log is immutable'); END;
DROP TRIGGER audit_no_delete;
DROP TRIGGER visit_no_delete;
DROP TRIGGER registration_no_delete;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events
WHEN NOT EXISTS (SELECT 1 FROM visits v JOIN patient_purge_requests r ON r.admission_id=v.admission_id WHERE v.id=OLD.visit_id)
BEGIN SELECT RAISE(ABORT,'Audit cannot be deleted'); END;
CREATE TRIGGER visit_no_delete BEFORE DELETE ON visits
WHEN NOT EXISTS (SELECT 1 FROM patient_purge_requests WHERE admission_id=OLD.admission_id)
BEGIN SELECT RAISE(ABORT,'Visit cannot be deleted'); END;
CREATE TRIGGER registration_no_delete BEFORE DELETE ON admission_registration
WHEN NOT EXISTS (SELECT 1 FROM patient_purge_requests WHERE admission_id=OLD.admission_id)
BEGIN SELECT RAISE(ABORT,'Registration provenance cannot be deleted'); END;
CREATE TRIGGER purge_admission_no_delete BEFORE DELETE ON admissions
WHEN NOT EXISTS (SELECT 1 FROM patient_purge_requests WHERE admission_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'Admission cannot be deleted'); END;
CREATE TRIGGER purge_request_guard BEFORE INSERT ON patient_purge_requests
WHEN NOT EXISTS (
 SELECT 1 FROM admissions a JOIN patients p ON p.id=a.patient_id
 JOIN staff_accounts s ON s.id=NEW.actor
 WHERE a.id=NEW.admission_id AND p.id=NEW.patient_id AND a.discharged_at IS NOT NULL
 AND p.cr_last4=NEW.cr_last4 AND s.role='HOD' AND s.status='approved' AND s.removed_at IS NULL
 AND (SELECT COUNT(*) FROM admissions WHERE patient_id=p.id)=1
)
BEGIN SELECT RAISE(ABORT,'Not an eligible discharged record or CR does not match'); END;
CREATE TRIGGER purge_patient_no_delete BEFORE DELETE ON patients
WHEN NOT EXISTS (SELECT 1 FROM patient_purge_requests WHERE patient_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'Patient cannot be deleted'); END;
CREATE TRIGGER purge_request_execute AFTER INSERT ON patient_purge_requests
BEGIN
 INSERT INTO patient_purge_log(id,actor,at,visit_count) VALUES(lower(hex(randomblob(16))),NEW.actor,NEW.at,(SELECT COUNT(*) FROM visits WHERE admission_id=NEW.admission_id));
 DELETE FROM audit_events WHERE visit_id IN (SELECT id FROM visits WHERE admission_id=NEW.admission_id);
 DELETE FROM visits WHERE admission_id=NEW.admission_id;
 DELETE FROM admission_registration WHERE admission_id=NEW.admission_id;
 DELETE FROM admissions WHERE id=NEW.admission_id;
 DELETE FROM patients WHERE id=NEW.patient_id;
 DELETE FROM patient_purge_requests WHERE admission_id=NEW.admission_id;
END;
