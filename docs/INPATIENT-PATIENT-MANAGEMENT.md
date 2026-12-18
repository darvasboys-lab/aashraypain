# Inpatient patient details and bed release
Applies to PHO and the other inpatient wards, preserving the existing role/ward assignment. OPD counsellor scope, OPD patient register, bulk closure, Google sync and Doctor/HOD OPD discharge remain unchanged.

## Deployment
Apply migration 0019_inpatient_detail_corrections.sql to the AASHRAY staff D1 database before deploying the Worker. The migration adds an audit table and its guards; it does not reset or rewrite existing rows. Do not change PEWS or the bound Google Apps Script for this update.

## Correct the same patient
Doctor, Ward Counsellor, OT and HOD can open an occupied inpatient bed, select Edit patient details, and correct the same patient's name, CR suffix, recorded age and sex. Verify the current CR independently, confirm the same patient and record a genuine reason. If the patient is a different person, do not edit; use the bed release workflow after clinical authorization.
Authorization, active admission, single patient/admission relationship, old/current values, and duplicate name/CR protection are checked atomically. The immutable correction audit records the actor, time, previous and corrected values and reason; it is retained in D1, not exported to Google Sheets. A retention-authorized permanent HOD purge removes the associated correction audit with the record.
Existing completed visits, scores, notes, admission and visit IDs are not rewritten. Correction of recorded demographics applies to subsequent care documentation, not retroactive rescoring. Current CR must be available and verifiable; a legacy record lacking a valid CR requires authorized administrative review, not identity guessing.

## Release a bed
Doctor, Ward Counsellor, OT and HOD may release an inpatient app bed only after the patient has already been clinically discharged by an authorized clinician. The app is not a medical discharge order. Confirm the patient's current CR and tick the documented discharge confirmation. The existing discharge record retains actor and timestamp, makes the bed vacant and keeps clinical history. A new patient must be registered as a separate admission. Open assessments cannot be finished after a bed is released; finish documentation first where possible. The HOD-only permanent deletion workflow is unchanged.
Existing HOD/Doctor archive visibility is preserved; the other roles do not receive broader access to archived patient data.
