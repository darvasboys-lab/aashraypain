-- AASHRAY only: retain admission identity and immutable assessment history.
ALTER TABLE admissions ADD COLUMN discharged_by TEXT REFERENCES staff_accounts(id);
CREATE TRIGGER discharge_immutable BEFORE UPDATE OF discharged_at,discharged_by ON admissions
WHEN OLD.discharged_at IS NOT NULL AND (NEW.discharged_at IS NOT OLD.discharged_at OR NEW.discharged_by IS NOT OLD.discharged_by)
BEGIN SELECT RAISE(ABORT,'Discharge record is immutable'); END;
CREATE TRIGGER visit_active_admission_insert BEFORE INSERT ON visits
WHEN NOT EXISTS(SELECT 1 FROM admissions WHERE id=NEW.admission_id AND discharged_at IS NULL)
BEGIN SELECT RAISE(ABORT,'Patient discharged; assessment is closed'); END;
CREATE TRIGGER visit_active_admission_finish BEFORE UPDATE OF ended_at ON visits
WHEN NEW.ended_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM admissions WHERE id=NEW.admission_id AND discharged_at IS NULL)
BEGIN SELECT RAISE(ABORT,'Patient discharged; assessment is closed'); END;
