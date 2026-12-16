-- OPD assessment slots, not physical inpatient beds. Existing wards unchanged.
INSERT INTO ward_catalog(name,display_name,bed_count,display_order) VALUES('OPD','OPD',5,7);
INSERT INTO ward_beds(ward,bed,cubicle,sort_index) VALUES('OPD','1',NULL,1),('OPD','2',NULL,2),('OPD','3',NULL,3),('OPD','4',NULL,4),('OPD','5',NULL,5);
CREATE TRIGGER opd_slot_count_after_insert AFTER INSERT ON ward_beds WHEN NEW.ward='OPD'
BEGIN UPDATE ward_catalog SET bed_count=(SELECT COUNT(*) FROM ward_beds WHERE ward='OPD') WHERE name='OPD'; END;
