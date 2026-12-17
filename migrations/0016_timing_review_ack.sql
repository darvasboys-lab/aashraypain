-- HOD acknowledgements only; never change clinical visits or timing detection.
CREATE TABLE timing_review_ack (
 hod_id TEXT NOT NULL REFERENCES staff_accounts(id),
 day TEXT NOT NULL,
 pattern_key TEXT NOT NULL CHECK(length(pattern_key)=64),
 acknowledged_at TEXT NOT NULL,
 PRIMARY KEY(hod_id,day,pattern_key)
);
