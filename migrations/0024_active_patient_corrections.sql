-- Keep the existing immutable audit and update triggers. Only extend the eligible
-- active admissions. An unchanged identity can be corrected for age/sex even
-- if a doctor previously reviewed a second child with the same name and CR suffix.
DROP TRIGGER IF EXISTS patient_detail_correction_guard;
CREATE TRIGGER patient_detail_correction_guard BEFORE INSERT ON patient_detail_corrections
WHEN NOT EXISTS (
 SELECT 1 FROM admissions a JOIN patients p ON p.id=a.patient_id
 JOIN staff_accounts s ON s.id=NEW.actor
 WHERE a.id=NEW.admission_id AND a.discharged_at IS NULL
 AND (SELECT COUNT(*) FROM admissions WHERE patient_id=p.id)=1
 AND s.status='approved' AND s.removed_at IS NULL AND s.resident_status IS NULL
 AND s.role IN ('Doctor','Counsellor','OT','HOD')
 AND (s.role<>'Counsellor' OR s.counsellor_scope IS NULL OR
      (s.counsellor_scope='Ward' AND a.ward<>'OPD') OR
      (s.counsellor_scope='OPD' AND a.ward='OPD'))
 AND p.name IS NEW.old_name AND p.cr_last4 IS NEW.old_cr AND p.months IS NEW.old_months AND p.sex IS NEW.old_sex
 AND NOT EXISTS (
  SELECT 1 FROM admissions other JOIN patients q ON q.id=other.patient_id
  WHERE (NEW.new_name<>p.name COLLATE NOCASE OR NEW.new_cr<>p.cr_last4)
    AND other.id<>a.id AND other.discharged_at IS NULL AND q.name=NEW.new_name COLLATE NOCASE AND q.cr_last4=NEW.new_cr
 )
)
BEGIN SELECT RAISE(ABORT,'CORRECTION_CONFLICT'); END;
