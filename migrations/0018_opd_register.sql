-- OPD encounter details and receipt of the exact immutable assessment row.
CREATE TABLE opd_register (
 visit_id TEXT PRIMARY KEY REFERENCES visits(id) ON DELETE CASCADE,
 patient_name TEXT NOT NULL,
 parent_name TEXT NOT NULL,
 diagnosis TEXT NOT NULL,
 instrument TEXT NOT NULL,
 score REAL NOT NULL,
 exported_at TEXT
);
CREATE TRIGGER opd_register_immutable BEFORE UPDATE ON opd_register
WHEN NEW.visit_id IS NOT OLD.visit_id OR NEW.patient_name IS NOT OLD.patient_name
 OR NEW.parent_name IS NOT OLD.parent_name OR NEW.diagnosis IS NOT OLD.diagnosis
 OR NEW.instrument IS NOT OLD.instrument OR NEW.score IS NOT OLD.score
 OR (OLD.exported_at IS NOT NULL AND NEW.exported_at IS NOT OLD.exported_at)
BEGIN SELECT RAISE(ABORT,'OPD register immutable'); END;
