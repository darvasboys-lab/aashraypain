-- Preserve existing patients; do not infer sex from name.
ALTER TABLE patients ADD COLUMN sex TEXT CHECK(sex IS NULL OR sex IN ('M','F'));
