-- AASHRAY only: extend Fourth Floor from 15 to 25 numbered beds.
-- Existing admissions, visits, staff, other wards and OPD are untouched.
INSERT INTO ward_beds(ward,bed,cubicle,sort_index)
WITH RECURSIVE n(i) AS (SELECT 16 UNION ALL SELECT i+1 FROM n WHERE i<25)
SELECT 'Fourth Floor',CAST(i AS TEXT),NULL,i FROM n;
UPDATE ward_catalog SET bed_count=(SELECT COUNT(*) FROM ward_beds WHERE ward='Fourth Floor') WHERE name='Fourth Floor';
