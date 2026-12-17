-- Add counselling assignment without rewriting any existing identity, session or clinical record.
-- NULL means existing counsellor, area not yet assigned by HOD; other roles also have NULL.
ALTER TABLE staff_accounts ADD COLUMN counsellor_scope TEXT CHECK(counsellor_scope IS NULL OR (role='Counsellor' AND counsellor_scope IN ('OPD','Ward')));
