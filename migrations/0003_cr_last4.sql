-- Fictional demo only: independent four-character CR suffix; retain internal IDs and history.
ALTER TABLE patients ADD COLUMN cr_last4 TEXT CHECK(cr_last4 IS NULL OR (length(cr_last4)=4 AND cr_last4 NOT GLOB '*[^0-9]*'));
UPDATE patients SET cr_last4=CASE id WHEN 'DEMO-1001' THEN '0001' WHEN 'DEMO-1002' THEN '0002' WHEN 'DEMO-1003' THEN '1003' WHEN 'DEMO-1004' THEN '1004' END WHERE id IN ('DEMO-1001','DEMO-1002','DEMO-1003','DEMO-1004');
