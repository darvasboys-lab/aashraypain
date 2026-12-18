-- Corrections to the SAME active inpatient, never a replacement or a clinical assessment edit.
CREATE TABLE patient_detail_corrections (
 id TEXT PRIMARY KEY,
 admission_id TEXT NOT NULL REFERENCES admissions(id) ON DELETE CASCADE,
 actor TEXT NOT NULL REFERENCES staff_accounts(id),
 at TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 250),
 old_name TEXT NOT NULL,
 old_cr TEXT NOT NULL,
 old_months INTEGER NOT NULL,
 old_sex TEXT,
 new_name TEXT NOT NULL CHECK(length(trim(new_name)) BETWEEN 1 AND 100),
 new_cr TEXT NOT NULL CHECK(length(new_cr)=4 AND new_cr NOT GLOB '*[^0-9]*'),
 new_months INTEGER NOT NULL CHECK(new_months BETWEEN 0 AND 1440),
 new_sex TEXT NOT NULL CHECK(new_sex IN ('M','F'))
);
CREATE INDEX patient_detail_correction_admission ON patient_detail_corrections(admission_id,at);
CREATE TRIGGER patient_detail_correction_guard BEFORE INSERT ON patient_detail_corrections
WHEN NOT EXISTS (
 SELECT 1 FROM admissions a JOIN patients p ON p.id=a.patient_id
 JOIN staff_accounts s ON s.id=NEW.actor
 WHERE a.id=NEW.admission_id AND a.ward<>'OPD' AND a.discharged_at IS NULL
 AND (SELECT COUNT(*) FROM admissions WHERE patient_id=p.id)=1
 AND s.status='approved' AND s.removed_at IS NULL AND s.resident_status IS NULL
 AND s.role IN ('Doctor','Counsellor','OT','HOD')
 AND (s.role<>'Counsellor' OR s.counsellor_scope IS NULL OR s.counsellor_scope='Ward')
 AND p.name IS NEW.old_name AND p.cr_last4 IS NEW.old_cr AND p.months IS NEW.old_months AND p.sex IS NEW.old_sex
 AND NOT EXISTS (
  SELECT 1 FROM admissions other JOIN patients q ON q.id=other.patient_id
  WHERE other.id<>a.id AND other.discharged_at IS NULL AND q.name=NEW.new_name COLLATE NOCASE AND q.cr_last4=NEW.new_cr
 )
)
BEGIN SELECT RAISE(ABORT,'CORRECTION_CONFLICT'); END;
CREATE TRIGGER patient_detail_correction_apply AFTER INSERT ON patient_detail_corrections
BEGIN
 UPDATE patients SET name=NEW.new_name,cr_last4=NEW.new_cr,months=NEW.new_months,sex=NEW.new_sex
 WHERE id=(SELECT patient_id FROM admissions WHERE id=NEW.admission_id);
END;
CREATE TRIGGER patient_detail_correction_no_update BEFORE UPDATE ON patient_detail_corrections
BEGIN SELECT RAISE(ABORT,'Patient detail correction is immutable'); END;
CREATE TRIGGER patient_detail_correction_no_delete BEFORE DELETE ON patient_detail_corrections
WHEN NOT EXISTS(SELECT 1 FROM patient_purge_requests WHERE admission_id=OLD.admission_id)
BEGIN SELECT RAISE(ABORT,'Patient detail correction cannot be deleted'); END;
