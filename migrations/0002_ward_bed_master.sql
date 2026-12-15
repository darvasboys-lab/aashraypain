-- AASHRAY only. Static ward layout from PEWS source commit 6a3d32f529169af8cc53c36bb19c3a48647efb3b,
-- cloudflare/migrations/0007_ward_cubicles_and_nurse_beds.sql. No PEWS data or binding.
CREATE TABLE ward_catalog (
 name TEXT PRIMARY KEY, display_name TEXT NOT NULL UNIQUE,
 bed_count INTEGER NOT NULL CHECK(bed_count>0), display_order INTEGER NOT NULL UNIQUE
);
INSERT INTO ward_catalog VALUES
 ('PHO Ward','PHO Ward',24,1),('BMT Ward','BMT Ward',10,2),
 ('PHO Day Care','Day Care Ward',20,3),('Fourth Floor','Fourth Floor',15,4),
 ('Private 1','Private 1',1,5),('Private 2','Private 2',1,6);
CREATE TABLE ward_beds (
 ward TEXT NOT NULL REFERENCES ward_catalog(name), bed TEXT NOT NULL,
 cubicle TEXT, sort_index INTEGER NOT NULL,
 PRIMARY KEY(ward,bed), UNIQUE(ward,sort_index)
);
INSERT INTO ward_beds
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<24)
SELECT 'PHO Ward',substr('ABCDEF',CAST((i-1)/4 AS INTEGER)+1,1)||CAST((i-1)%4+1 AS TEXT),
 substr('ABCDEF',CAST((i-1)/4 AS INTEGER)+1,1),i FROM n;
INSERT INTO ward_beds
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<10)
SELECT 'BMT Ward',CAST(i AS TEXT),NULL,i FROM n;
INSERT INTO ward_beds
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<20)
SELECT 'PHO Day Care','D'||CAST(i AS TEXT),NULL,i FROM n;
INSERT INTO ward_beds
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<15)
SELECT 'Fourth Floor',CAST(i AS TEXT),NULL,i FROM n;
INSERT INTO ward_beds VALUES ('Private 1','Private 1',NULL,1),('Private 2','Private 2',NULL,1);
-- Relabel only the four known synthetic admissions. Their IDs, visits and audit events remain intact.
UPDATE admissions SET ward='PHO Ward',bed=CASE id WHEN 'DEMO-1001' THEN 'A1' WHEN 'DEMO-1002' THEN 'A2' WHEN 'DEMO-1003' THEN 'B1' WHEN 'DEMO-1004' THEN 'B2' END
WHERE patient_id=id AND ((id='DEMO-1001' AND ward='PHO A' AND bed='01') OR
 (id='DEMO-1002' AND ward='PHO A' AND bed='02') OR
 (id='DEMO-1003' AND ward='PHO B' AND bed='05') OR
 (id='DEMO-1004' AND ward='PHO B' AND bed='06'));
CREATE TRIGGER admission_known_bed_insert BEFORE INSERT ON admissions
WHEN NOT EXISTS (SELECT 1 FROM ward_beds WHERE ward=NEW.ward AND bed=NEW.bed)
BEGIN SELECT RAISE(ABORT,'Unknown ward or bed'); END;
CREATE TRIGGER admission_known_bed_update BEFORE UPDATE OF ward,bed ON admissions
WHEN NOT EXISTS (SELECT 1 FROM ward_beds WHERE ward=NEW.ward AND bed=NEW.bed)
BEGIN SELECT RAISE(ABORT,'Unknown ward or bed'); END;
