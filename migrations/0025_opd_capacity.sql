-- OPD bed numbers are temporary slots. Never renumber admissions or edit history.
WITH RECURSIVE slots(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM slots WHERE n<15)
INSERT OR IGNORE INTO ward_beds(ward,bed,cubicle,sort_index)
SELECT 'OPD',CAST(n AS TEXT),NULL,n FROM slots;

DELETE FROM ward_beds WHERE ward='OPD' AND sort_index>15 AND NOT EXISTS (
 SELECT 1 FROM admissions a WHERE a.ward='OPD' AND a.bed=ward_beds.bed AND a.discharged_at IS NULL
);
UPDATE ward_catalog SET bed_count=(SELECT COUNT(*) FROM ward_beds WHERE ward='OPD') WHERE name='OPD';

-- Both normal and pending-work closure discharge the cohort in one statement.
CREATE TRIGGER IF NOT EXISTS opd_reset_after_close AFTER UPDATE OF discharged_at ON admissions
WHEN NEW.ward='OPD' AND OLD.discharged_at IS NULL AND NEW.discharged_at IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM admissions WHERE ward='OPD' AND discharged_at IS NULL)
BEGIN
 DELETE FROM ward_beds WHERE ward='OPD' AND sort_index>15;
 UPDATE ward_catalog SET bed_count=(SELECT COUNT(*) FROM ward_beds WHERE ward='OPD') WHERE name='OPD';
END;
