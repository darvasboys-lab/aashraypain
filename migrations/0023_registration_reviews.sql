-- Apply before releasing the new Worker. Keep only IDs and review time for audit.
CREATE TABLE registration_reviews (
 admission_id TEXT PRIMARY KEY NOT NULL,
 doctor_id TEXT NOT NULL,
 reviewed_at TEXT NOT NULL,
 matched_ids TEXT NOT NULL CHECK(json_array_length(matched_ids)>0),
 snapshot_current INTEGER NOT NULL CONSTRAINT review_snapshot_changed CHECK(snapshot_current=1)
);
CREATE TRIGGER registration_review_no_update BEFORE UPDATE ON registration_reviews
BEGIN SELECT RAISE(ABORT,'Registration review is immutable'); END;
CREATE TRIGGER registration_review_no_delete BEFORE DELETE ON registration_reviews
BEGIN SELECT RAISE(ABORT,'Registration review is immutable'); END;

DROP TRIGGER registration_duplicate_active;
CREATE TRIGGER registration_duplicate_active BEFORE INSERT ON admissions
WHEN NEW.discharged_at IS NULL AND EXISTS (
 SELECT 1 FROM admissions a JOIN patients existing ON existing.id=a.patient_id
 JOIN patients incoming ON incoming.id=NEW.patient_id
 WHERE a.discharged_at IS NULL AND existing.name=incoming.name COLLATE NOCASE
 AND existing.cr_last4=incoming.cr_last4
 AND NOT EXISTS (
  SELECT 1 FROM registration_reviews r JOIN staff_accounts s ON s.id=r.doctor_id
  JOIN json_each(r.matched_ids) m ON m.value=a.id
  WHERE r.admission_id=NEW.id AND s.role='Doctor' AND s.status='approved'
 )
)
BEGIN SELECT RAISE(ABORT,'Matching active patient already registered'); END;
