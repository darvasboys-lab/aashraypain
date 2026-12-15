-- One-time AASHRAY sample reset, explicitly requested by owner.
-- Never run against PEWS. Stop if any non-seeded patient/admission exists.
CREATE TABLE aashray_sample_reset_guard (ok INTEGER NOT NULL CHECK(ok=1));
INSERT INTO aashray_sample_reset_guard
SELECT CASE WHEN NOT EXISTS (
 SELECT 1 FROM patients WHERE NOT (
 (id='DEMO-1001' AND name='Demo Child A') OR
 (id='DEMO-1002' AND name='Demo Child B') OR
 (id='DEMO-1003' AND name='Demo Child C') OR
 (id='DEMO-1004' AND name='Demo Child D')
 )
) AND NOT EXISTS (
 SELECT 1 FROM admissions WHERE id<>patient_id OR id NOT IN ('DEMO-1001','DEMO-1002','DEMO-1003','DEMO-1004')
) AND NOT EXISTS (
 SELECT 1 FROM visits v WHERE NOT EXISTS (SELECT 1 FROM admissions a WHERE a.id=v.admission_id)
) AND NOT EXISTS (
 SELECT 1 FROM audit_events e WHERE NOT EXISTS (SELECT 1 FROM visits v WHERE v.id=e.visit_id)
) AND (SELECT COUNT(*) FROM ward_beds)=71
THEN 1 ELSE 0 END;
DROP TRIGGER audit_no_delete;
DROP TRIGGER visit_no_delete;
DELETE FROM audit_events WHERE visit_id IN (SELECT id FROM visits WHERE admission_id IN ('DEMO-1001','DEMO-1002','DEMO-1003','DEMO-1004'));
DELETE FROM visits WHERE admission_id IN ('DEMO-1001','DEMO-1002','DEMO-1003','DEMO-1004');
DELETE FROM admissions WHERE id IN ('DEMO-1001','DEMO-1002','DEMO-1003','DEMO-1004');
DELETE FROM patients WHERE id IN ('DEMO-1001','DEMO-1002','DEMO-1003','DEMO-1004');
CREATE TRIGGER visit_no_delete BEFORE DELETE ON visits BEGIN SELECT RAISE(ABORT,'Visit cannot be deleted'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT,'Audit cannot be deleted'); END;
DROP TABLE aashray_sample_reset_guard;
