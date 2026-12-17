# PGICH AASHRAY V0.2 — local fictional-data starter

This is an independent development foundation, NOT a clinical app or an authorized remote deployment. Four synthetic children only. Never enter real clinical or staff data. The Worker rejects non-loopback hostnames; that is a development guard, not production authentication. Role switching is deliberately fictional. No existing PEWS configuration, database ID, credentials, cron, patient data or live endpoints are copied. No remote database has been provisioned.

## Run on Windows PowerShell
From the extracted folder:

```powershell
node --version
node --test tests/local.test.mjs
npx.cmd --yes wrangler@4.164.0 d1 migrations apply pgich-aashray-demo --local
npx.cmd --yes wrangler@4.164.0 dev --local --ip 127.0.0.1 --port 8787
```

Open http://127.0.0.1:8787. Use only the fictional identifier cards supplied by the app. Data persists locally across browser reloads. To preserve it, keep `.wrangler` local state; do not commit it. Node 22+ needed for the SQLite test adapter. The Wrangler local runtime itself has not been exercised in the authoring environment; tests use actual SQLite with a small D1 adapter.

## Reuse PEWS rather than rewrite it
Source: `darvasboys-lab/PWES-Scoring-`, branch `feature/pews-v102-nurse-onboarding-20261212`, verified commit `6a3d32f529169af8cc53c36bb19c3a48647efb3b`. Verified V102 source has a V100 combined CSS bundle (19 layers), Airbnb pearl-white palette, champagne-gold header, onboarding and compact mobile UI. This starter uses the actual verified palette and header design with AASHRAY-specific selectors, not the complete PEWS bundle. Import the pinned source as a reference (not as deployable application code):

```powershell
powershell -ExecutionPolicy Bypass -File .\import-pews-reference.ps1
```

The optional local import is read-only toward PEWS. Imported code is ignored by Git and outside `public/`. Review `prototype/static/pews-ui-bundle.css`, `airbnb-pews.css`, `developer-credit.css`, `app.js`, `index.html`, `cloudflare/src/worker.js`, `cloudflare/tests` and `docs` before selectively porting the components. The script has not been executed here (no access to the user's local checkout). Do not copy PEWS clinical logic, legacy demo permissions, data, or credentials.

## Implemented in this starter
- Responsive four-role fictional demo and PEWS-inspired palette; pain scoring from the supplied draft protocol; no invented counsellor/OT scores.
- D1 schema for patients, admissions, visits and audit events. Unique occupied bed and append-only finished visits. Server start/end times, IST day, two-identifier demo match, server validation, duplicate finish rejected. Day view and longitudinal history read from D1. Unfinished visits remain stored but are not yet surfaced or closed in the UI.
- Local test suite: scoring range and completeness, same-origin/loopback guard, start/finish, duplicate handling, audit immutability, unscored counsellor observations.

## Next porting sequence (not yet implemented)
1. Port PEWS V102 remembered onboarding, automatic home, verified staff identity and role authorization, ward preferences; do not remember patient identifiers in local storage. Port only security behavior after separate review; demo role switching must be removed before clinical use.
2. Port reusable patient transfer, discharge and encounter history components; add approved data retention, correction records, clinician-reviewed care plans, staff duty/coverage and missed-visit workflows. Add abort/expiry for incomplete visits and an idempotent start flow. Timestamps reflect documentation elapsed time, not verified presence.
3. Port mini historical charts, compact HOD Smart Summary, mobile navigation, loading state, style bundling and regression tests. Add accessibility checks and desktop/tablet browser tests. Current UI is adapted, not a pixel-perfect copy.
4. Complete clinician-approved scoring, age/fallback and sedation policy; obtain official FPS-R graphics/permissions; counsellor and OT instruments and thresholds are pending. Keep missing data grey. No composite clinical score.
5. Only after review, create a NEW Cloudflare Worker `pgich-aashray` and NEW D1 `pgich-aashray-db` in the existing account. Confirm account quota, approved data hosting, access controls, encryption, backup, retention and recovery. Keep PEWS bindings untouched. Do not use the placeholder database ID for remote deployment. Do not remove local-only guard until real authorization and security tests are complete. No `--remote` command is supplied here.

Source basis: user-supplied Pediatric Pain Scores PDF, Palliative Care presentation and HOD messages. Clinical thresholds are draft until signed off; documentation is not treatment advice.

## Hosted demo V0.2.1 (optional)
The default configuration remains local-only. A separate ignored wrangler.hosted.toml must specify Worker pgich-aashray-demo, new D1 pgich-aashray-demo-db, HTTPS workers.dev, run_worker_first=true for every asset, preview_urls=false and AASHRAY_HOSTED_DEMO=1. Deploy with a randomly generated 32–64 lowercase hexadecimal DEMO_PASSWORD as a Cloudflare secret, never in Git. Every hosted route is password protected and the demo fails closed when the secret is missing. Use only fictional records. The shared demo password and role switching do not constitute clinical staff authentication. No existing PEWS resources should be edited, migrated or deployed. See deploy-demo.ps1 for first deployment; use an authenticated account and verify the account and unused resource names before proceeding. Hosted runtime verification is still required.

## V0.2.2 — PGICH ward and bed master
AASHRAY migration 0002 adds the six ward groups and 71 beds from the pinned PEWS static source. It remaps only four original synthetic admissions to PHO A1, A2, B1, B2, preserving admission IDs and visit/audit history. The UI includes all wards and a bed directory, with empty beds neutral and excluded from visit denominators. Occupancy is AASHRAY-only, not a live PEWS or hospital census. Apply migrations before deploying the updated Worker. Do not run first-deployment script for an existing installation.

## V0.2.3 — separate mobile dashboard links
/doctor, /counsellor, /ot and /hod open their corresponding dashboard directly; / retains the demo role directory and HOD preview. Same shared demo password and D1, no extra Worker, no schema change. These routes are navigation only, not role authorization. All routes and assets remain behind the existing demo access gate. Real role authorization and separate identities are required before clinical use.

## V0.2.4 — compact progress, staff settings and CR verification
Four-digit CR suffixes are TEXT, not numbers. Synthetic examples: Demo Child A 0001, B 0002, C 1003, D 1004. Internal patient and admission IDs are unchanged. Staff profile is role-specific on-device localStorage, and each visit stores a self-reported staff name/designation snapshot; it is not authenticated. Use fictional identities only. Compact header retains a small demo notice, with no large banner; daily progress uses slim bars. Apply AASHRAY migration 0003 before deployment.

## V0.2.5 — prefilled designation
Staff settings prefill Doctor, Counsellor, Occupational Therapist or HOD from the selected dashboard. Previously saved custom designations are retained and the field remains editable. No database migration is needed for this change.

## V0.2.6 — first-launch staff setup and cleaner mobile screens
Dedicated role links prompt once when a saved local profile is absent. Names are uppercase; Doctor displays the Dr. prefix without duplication. Local profile persists in browser storage until cleared; it is not a staff login. Main screens use short labels and one discreet Test footer. Existing identity validation, authentication gate and sample-data restrictions remain. No new database migration.

## One-time empty-start reset
Migration 0004_reset_sample_data.sql permanently removes only the four original seeded sample patients and their AASHRAY admissions, visits and audit events. It refuses unrecognized patient/admission records and preserves all 71 beds and immutable history triggers for future records. The default sample fixtures in tests continue to load migrations 0001–0003; separate reset tests exercise 0004. Device profiles are unchanged. Empty beds are not yet registrable: patient registration is a separate development task. Use sample data only.

## V0.2.7 — one shared patient registration
All four demo dashboards can register an empty bed once with uppercase patient name, four CR digits and age (required for scale suggestion). The API creates the patient, admission and staff provenance in one atomic D1 batch; unique occupied bed protects against concurrent overwrites, and a matching active name+CR elsewhere requires review. CR suffix is not globally unique. Every role sees the same record and can confirm the displayed identifiers at the bedside without retyping. Lists refresh every 12 seconds while visible and idle and on focus; never refresh an assessment or registration form. Each assessment stays separate by role. Apply migrations 0004 (sample reset, only if not already applied) and 0005 before deploy. Registration is testing only; no real patient data, true staff authorization, transfers or discharge yet.

## V0.2.8 — obvious add-patient action
Every role has a full-width Add patient action even when zero beds are occupied. Choose a ward and a vacant bed, then enter name, CR and age. Vacant bed tiles also open this form with the bed selected. First-time profile setup resumes the selected add action. Successful registration returns to that ward with the new patient visible. No additional database migration beyond 0005. Hosted demo remains sample-only.

## V0.2.9 — pain-coloured bed selector
All roles share the latest recorded Doctor assessment for bed colours. Today's completed score: 0 green, 1–3 amber, 4–6 coral/red, 7+ deep red (display subdivisions of existing draft pain categories, not new clinical thresholds). Scores use their original instrument denominator; no cross-scale conversion. Older scores remain visible as Last score in grey; unavailable, invalid, or absent assessments are grey, never green. Vacant beds remain white with + Add. The existing shared refresh updates colours. No database migration. Clinical approval remains pending.

## V0.3.0 — age-driven pain and quick entry
Primary pain scale selected from stored completed months and displayed during registration and assessment. Only protocol fallback options are offered, with server-side age checks; changing scale clears previous unsaved pain selections after confirmation. M/F radio tiles are required on new registrations; existing patient sex remains unknown rather than invented. Years/months segmented controls, numeric CR keyboard, uppercase names, larger pain score targets and original triage categories. Apply 0006_patient_sex.sql before deploy. PEWS quick-entry reference inspected read-only; no changes to external repositories. Official FPS-R face asset and clinical approval remain pending.

## V0.3.1 — OT quick-entry observations
Age-relative ADL, mobility, strength, joint movement and fatigue are selectable descriptive observations; no default normal selections, no invented numerical score or color thresholds. Each domain permits Not assessed / Not applicable. Optional multi-select interventions and optional notes/goals are saved into the existing notes and plan fields. At least one actual observation or free-text observation is needed for Completed. Existing OT observations remain readable. No DB migration; official OT measures and HOD approval remain pending. Counsellor form unchanged.

## V0.3.2 — counsellor quick entry
Child psychological distress, emotional/behavioural distress, quality of life/participation and sleep; parental distress, family psychosocial distress, caregiver burnout and bereavement support needs use descriptive tap choices, including Not assessed and Not applicable. Options are proposed documentation categories, not validated instruments. Nothing normal is preselected. Multi-select intervention/plan and optional notes use the existing fields. At least one reported/observed finding or free-text observation is required for Completed. No new database migration; OT and Doctor remain unchanged. Formal counsellor score and thresholds await HOD approval.

## V0.3.3 — visual refinement
Bright emerald daily-progress fill with mint track and dark green figures, separate champagne-gold primary actions, refined mobile spacing, neutral vacant beds and lighter cards. Existing clinical pain colors, patient entry, scoring and database behavior are unchanged. No new migration.

## V0.3.4 — colour-coded visit history and protected timing review
Historical completed Doctor rows use their own pain score/scale and original denominator, with unscored visits neutral. A separate HOD timing review is unlocked with `HOD_REVIEW_PASSWORD` (minimum 16 characters, distinct from DEMO_PASSWORD). Store using Wrangler secret put, never in source. The endpoint uses existing server timestamps to group current IST day's completed OT/counsellor visits by self-reported role and staff name, flags three or more durations strictly below 30 seconds, and lists patient/bed/time evidence for review. No alert for a single quick visit or noncompleted outcomes; no automatic discipline, no clinical inference. Threshold is provisional, not validated; timing records documentation time, not bedside presence. Alert endpoint is secret-gated and not part of general API payload; ordinary visit data remains shared under the existing demo login, so not complete clinical role separation. No schema changes. Real staff auth and clinical approval still required.

## V0.3.5 — individual test staff accounts
Replaces shared Basic auth and HOD review passcode with username + four-digit PIN, pending approval, server-side role and session checks, per-user/IP throttling and salted peppered PBKDF2 PIN storage. Set STAFF_AUTH_KEY to a private random 64-character lowercase hex string. HOD creates an account on /hod; operator approves that exact pending HOD username once via D1. HOD approves/revokes other accounts in Staff accounts. New visits and registrations store staff account IDs; prior records preserved. Twelve-hour HttpOnly SameSite Strict sessions, Secure on HTTPS. Sign out on shared devices. Four digits are NOT suitable for real medical records; hospital approval and stronger authentication needed before clinical deployment. Apply 0007 before deployment. Existing DEMO_PASSWORD and HOD_REVIEW_PASSWORD are no longer used. Local legacy API is test-only and impossible on hosted mode.

## V0.3.6 — new user wording
Registration link reads New user? Create account. HOD registration explains one-time administrator approval; regular users still require HOD approval. No passwordless link or authentication bypass; browser password managers can offer to save credentials on a private device. No new migration.

## V0.3.7 — HOD notification bell
Assessment timing review is removed from the dashboard body and accessible from a header bell beside Settings only for authenticated HOD accounts. The badge counts current-day flagged staff patterns; zero hides the badge. Tap to view the existing review details. Server-side HOD authorization and threshold rules unchanged. No new database migration.

## V0.3.8 — persistent sessions and HOD staff profiles
Sign out is at the bottom of Settings and asks for confirmation. Test sessions use a rolling 30-day validity, renewed on authenticated startup and periodically while visible, at most once per day per session. Manual sign-out and revocation still terminate access; browser cookie removal or 30 days without renewal requires sign-in. HOD can tap a staff account to inspect the latest 100 account-linked visits and registrations and exact current-day/total counts. This is a server-authorized read-only view, not impersonation; no PIN or hash is exposed, older unauthenticated records remain unattributed. No DB migration. Sample data only; stronger auth and clinical approval required.

## V0.3.9 — staff approval shortcut
HOD-only S button next to timing notifications and Settings; badge displays the exact pending approval count and is hidden at zero. Staff account list moved into a modal, grouped by status, with the existing read-only profile and approval/revocation controls. Refreshes on sign-in, every 12 seconds while visible, focus and after approval. Uses the existing HOD-authorized API; no migration.

## V0.4.0 — Doctor/HOD patient summary
Doctor and HOD patient-name clicks and View journey show history plus copy-ready longitudinal pain summary. Uses actual first and latest valid completed scores, daily latest completed scores, recorded notes and plans, admission registration date, and existing discharge timestamp if available. No invented symptoms, discharge, or improvement; stale/missing data and different instruments explicitly distinguished. No discharge workflow added; active admissions remain active. Doctor can still start/reassess directly. Copy only into approved clinical systems after review. Existing sample-data restriction remains. No migration.

## V0.4.1 — full scale names and connected visit timeline
Copied patient summary lists every recorded Doctor assessment by date and time in IST with full pain instrument name and original denominator. Timeline cards use newest-first order in all clinical patient logs and HOD staff profiles. Doctor/HOD summaries remain restricted to their roles; OT/counsellor patient logs show their own discipline using existing role-filtered API. Unscored observations stay neutral. No new migration.

## V0.4.2 — clinical paragraph summary
Copied summary is a single clinical paragraph starting with patient name, CR suffix presented as CR number, age/sex, ward and admission date (DD/MM/YYYY), then each actual pain score using the full scale name, without timestamps, colour labels, boilerplate or headings. The optional Prepare discharge summary checkbox only changes narrative wording; it does not discharge a patient or free a bed. Without that selection the paragraph states the latest recorded assessment; documented discharge timestamps are honoured if available. No database migration.

## Temporary four-role interactive preview
Run `node preview/build.mjs` then `npx.cmd --yes wrangler@4.173.1 deploy --config wrangler.preview.toml`. This publishes a separate static-only Worker `pgich-aashray-preview` with no D1 bindings, secrets, or production API calls. Four role tabs reuse the actual UI and score validation; mock state lives only in the open browser page. Refresh resets to fictional seed records. Disable/remove the preview independently when review is finished. Normal staff sign-in and role enforcement are unchanged. Never enter real patient identifiers.

## V0.4.3 — draft formal assessment result capture (15 Dec 2026 counsellor proformas)
Optional formal assessment section, separate from daily observations. Source-based item calculators for GHQ-12, DASS-21, CRIES-13, SDQ self-report and ZBI short versions; official score capture for PedsQL, PedsQL fatigue, CARS2-ST, ZBI revised, Distress Thermometer and retired adult PROMIS-29 v2.0. Case history headings for counsellor. Raw responses and computed results saved in existing immutable visit items; human-readable results appended to notes for authorized histories. No reproduced copyrighted forms. Age/form/respondent selection required; no universal colour severity or automatic diagnostic conclusions. No mandatory frequency imposed; clinical approval and applicable electronic-use permissions required. AIIMS INDT-ADHD remains unavailable. No migration. Both hosted and isolated preview supported.

## V0.4.5 — common staff link and remembered role
Share only the hosted Worker root URL. First-time browsers select Doctor, OT, Counsellor or HOD, then register or sign in. The selected role is a local preference, not an authorization grant; the approved server account always determines the actual dashboard. The root stays the common entry point after login. Staff accounts remain pending until HOD approval; initial HOD requires trusted operator approval as before. Existing rolling 30-day sessions, logout, revocation, throttling and patient API authorization remain unchanged. No PIN or session token is saved in localStorage. Clearing browser data removes the remembered role. The separate static preview retains its unrestricted fictional role tabs; do not share it for staff data entry. Test only, no real patient data until production authentication and clinical governance approval.

## V0.4.6 — HOD Remove User
HOD may permanently remove pending, approved or revoked non-HOD users from active staff groups. Removed identities appear in a read-only history group; usernames remain reserved. Their sessions are deleted and ordinary approval cannot restore the account. Clinical visits, registrations and audit data retain the original staff identity. Removal records the HOD ID and timestamp. Apply migration 0008 to AASHRAY D1 before deploying the hosted Worker. No PEWS changes. The static preview simulates removal without touching D1.

## V0.4.7 — Ward-first bed directory
All six ward names remain visible. Selecting a ward reveals only its beds; tapping again collapses them. Selection is independent of the existing patient-list filter and survives routine refreshes and return from registration. Vacant beds show the bed identifier only and register on tap; occupied beds retain patient names, clinical pain labels and existing actions. Raised glass press styling honors reduced-motion preferences. No database or assessment logic changes.

## V0.4.8 — discharge and bed turnover
Doctor and HOD can document an authorized discharge after CR confirmation. The admission receives an immutable discharge time and staff account ID (migration 0009). The bed is immediately available for a new admission with a new ID. Historical completed assessments and audit records are retained and visible in a collapsed Doctor/HOD discharge archive; OT/counsellor active lists exclude discharged patients. Unfinished visits remain in the audit history but cannot be completed after discharge. No clinical discharge decision is automated. Static preview simulates the same behavior. Apply migration 0009 to AASHRAY D1 before hosted deployment; never apply it to PEWS.

## V0.4.9 — clean staff evaluation rollout
Run deploy-staff.ps1 from an existing AASHRAY checkout with authenticated Wrangler and verified wrangler.hosted.toml. It creates a separate pgich-aashray-staff Worker and pgich-aashray-staff-db, applies existing migrations (0004 removes the original seed rows), and verifies zero patients, admissions, visits, audit events, registrations, staff and sessions plus 71 beds/6 wards before deployment. Old demo and PEWS databases are not changed or deleted. Staff create new accounts with passwords of at least 12 characters; initial HOD requires operator approval, then HOD approves the other staff. Existing demo PIN accounts are not migrated. The staff UI removes repetitive sample notices and retains one compact evaluation notice; developer preview remains isolated and labelled. This is a staff evaluation build, not clinical production authorization. Independent security review (including MFA, access scope, backup/restore and privacy), clinical scale approval and institutional permission remain necessary before identifiable patient use.

## V0.5.0 — four-digit staff evaluation PIN
New accounts use exactly four numeric digits, including leading zeros. The mobile field opens a numeric keypad. Existing V0.4.9 accounts may still sign in through the existing-password option; no credentials or records are reset. Approval, throttling, salted/peppered hashing, session revocation and evaluation notice remain. This is for fictional/non-identifiable evaluation data only, not clinical production. No database migration required for this authentication change. If wrangler.staff.toml already exists, deploy to that verified Worker; otherwise use deploy-staff.ps1 to create the separate empty evaluation database.

## V0.5.1 — staff interface cleanup
Owner reports institutional approval. Removed the staff-evaluation banner and prototype wording from the staff-facing interface. Retained clinically meaningful review labels, identity checks, scale instructions, discharge confirmation and developer-preview sample-data labels. This cosmetic release does not independently validate clinical scales, strengthen PIN-only authentication, establish privacy compliance, or change the existing clinical data access policy. No database migration or PEWS changes.

## V0.5.2 — in-app Read me
A circled information button in the shared header opens an offline-content guide with eight expandable sections: onboarding, Doctor pain methods and colour legend, Counsellor daily and formal instruments, OT, HOD, ward directory and patient journey, recorded data/access, and source/protocol interpretation. All 12 specialist catalog entries are covered with actual implemented methods, distinguishing calculated scores from official external result entry. Guide contains no patient data, network calls or new permissions. The same guide is included in the developer preview. No database, scoring, authentication or PEWS changes.

## V0.5.3 — full instrument names
Pain scale headings, age preview, fallback controls, timeline and summary chips now display the abbreviation followed by the full name in parentheses on a smaller second line. Specialist assessment selections show the same expanded label beneath the native dropdown; Read me headings follow the same design. Native dropdown options and narrative/copyable clinical text remain readable plain text. No scoring or storage changes.

## V0.5.4 — ward occupancy waterline
Each ward directory tile fills vertically from the bottom in a translucent slate-blue glass gradient proportional to occupied distinct bed positions / ward capacity. Existing text counts, tap-to-expand and pain-coloured individual beds remain unchanged. The previous rendered percentage is used when available, including discharge decreases; initial display fills from empty. Reduced-motion users see the final value immediately. Active ward uses a light outlined glass state. No database, clinical scoring, authentication or PEWS changes.

## V0.5.5 — approved compact ward occupancy bar
Replaces the full-tile waterline with a four-pixel rounded slate-blue progress indicator at the bottom of each ward button. Only ward names are visually shown on collapsed tiles; exact occupied/capacity counts remain available to assistive technology, in the selected ward panel, and in the overall directory header. The indicator automatically fills or drains horizontally based on actual occupied bed positions. Shared directory for all four roles; no clinical or database changes.

## V0.5.6 — staff title cleanup
Normalize leading Dr/Dr. prefixes at registration and display, including repeated and no-space variants, without treating names such as Dravid as titles. Doctor retains one automatic prefix; other roles retain a single explicitly entered prefix. Existing account and visit records are not rewritten; header, account settings, staff list, profiles and visit displays normalize names on rendering. No migration.

## V0.5.7 — short dates and controlled discharge purge
Display dates as DD Mon YY in IST without changing stored timestamps. HOD-only permanent deletion of one discharged admission requires matching CR, typed DELETE and explicit hospital-retention authorization. Migration 0010 preserves routine immutable record protections and uses a scoped atomic trigger to remove registration, admission, patient, visits and visit audits, leaving an administrative log containing only actor, timestamp, count and random event ID. Rejects shared patient IDs with multiple admissions, active records and unauthorized users. Does not erase D1 recovery snapshots or external copies. Preview does not expose this destructive action. Apply migration before deploying. Frozen AASHRAY Glass v1.0 and PEWS remain untouched.

## V0.5.8 — HOD per-visit timing
The existing HOD staff profile displays each patient visit with a dedicated duration panel, start and finish times in IST and a short visit date. Duration is calculated from stored server timestamps and displayed in hours/minutes/seconds, without inventing time for unfinished or invalid visits. Cross-midnight visits include both dates. The value measures recorded assessment start-to-save elapsed time, not independently measured bedside contact. No database migration, permissions or timing-review threshold changes.

## V0.5.9 — understated visit timings
Replaces the staff profile timing panel with two small muted text lines inside the existing visit card: date and start/finish time, then duration. No nested card, border, large numbers or new badge. Keeps the same recorded timestamps, cross-midnight handling and missing-time behavior. No database changes.

## V0.5.10 — compact ward, bed and duration line
In HOD staff profiles, patient name is on its own line; ward, bed and recorded visit duration share the next small muted line. Date and start/end time remain below. No timing or database changes.

## V0.5.11 — AASHRAY silver wordmark
The common header and browser title now read AASHRAY, retaining the medical emblem and Care · Comfort · Compassion · Hope tagline. A restrained silver shimmer passes across the letters for approximately 1.5 seconds every 10 seconds. The emblem and surrounding layout remain stationary; reduced-motion and forced-color users see a static readable wordmark. Institutional attribution in the guide remains unchanged. No clinical or database changes. The frozen AASHRAY Glass v1.0 archive is unchanged.

## V0.5.12 — Silver Star shimmer
The silver reflection sweeps left to right across AASHRAY, resolving into a tiny four-point silver sparkle beside the final Y, then fading. One synchronized ten-second CSS cycle, no layout movement, decorative SVG excluded from accessibility tree, and static wordmark in reduced-motion or forced-colors modes. No clinical or database changes.

## V0.5.13 — persistent Silver Star
The tiny silver star stays visible beside the final Y throughout the resting phase, gently contracts and disappears just before the shimmer, remains hidden while the reflection sweeps across the name, then reappears and settles at the end. Ten-second cycle; static star remains visible with reduced motion. No database changes.

## V0.5.14 — OPD assessment slots
Adds OPD to the shared directory and ward filters with five initial numbered virtual slots. Approved staff can tap Add more to create one additional persistent slot at a time (up to 1000). The database allocates the next number atomically and updates OPD capacity automatically. Inpatient capacity remains 71 beds. Existing registration, assessment and discharge workflows apply to OPD; Doctor/HOD discharge releases the slot for reuse. Apply migration 0011 before deployment. PEWS and frozen design archive unchanged.

## V0.5.15 — OPD first
OPD is listed first in the shared ward directory, ward selectors and registration options, with the existing inpatient ward order preserved. All wards remains the default dashboard filter. The API orders OPD first without modifying existing catalogue IDs, capacity or stored display-order values. No additional database migration.

## V0.5.16 — balanced compact ward grid
OPD and PHO share the first row; BMT and Day Care share the second; Fourth Floor takes half the third row, with Private 1 and Private 2 each taking a quarter. All ward buttons retain the glass theme, touch height, selection and occupancy indicators. Responsive private-room text can wrap at the space on narrow screens. No clinical or database changes.

## V0.5.17 — colourful home-screen identity
Adds a dedicated teal-to-indigo AASHRAY icon with a white heart, medical cross and silver star. SVG favicon, 192/512 PNG icons and a separate maskable Android icon are included in a standalone web app manifest. The in-app Glass UI stays unchanged. No service worker or offline patient-data caching added. Existing installed shortcuts may retain their old icon until removed and recreated. No database changes.

## V0.5.18 — compact mobile dashboard
Approved compact layout: rounds title and ward selector share a non-wrapping grid row, with the date below the title. Removes duplicate hosted role heading (preview role switcher retained). Patient directory combines active and discharged records in two segmented buttons for Doctor/HOD, while OT/Counsellor retain only active patients. Active list follows the selected ward; archive remains all wards as before. History, assessment, discharge and HOD purge actions retained; tab selection survives refresh and resets on session/preview role change. Glass styling and ward layout unchanged. No database changes.

## V0.5.19 — optional Doctor clinical overview
Approved Doctor accounts can choose Clinical overview in My account settings. The device-local preference is scoped to the signed-in account ID and changes presentation only. It summarizes active patients, latest daily Doctor assessment completion, pending assessments and discharged patients in the selected ward. It does not impersonate HOD, grant additional data, alter approval, change credentials, suppress audit events or expose other disciplines' private records. Existing rounds layout remains default. No backend or database changes.

## V0.5.20 — unlimited OPD slot creation
Removes the application-defined 1000-slot ceiling in hosted and preview modes. Uses the inserted row returned by SQLite rather than a change-count equality check, which can misinterpret D1's capacity-trigger update as a failed insert. Existing sequential allocation and capacity trigger are retained. Regression coverage includes the returned slot number, adding slot 1001, retained OPD registration and unchanged 71 inpatient beds. No migration or data reset required.

## V0.5.21 — five-second Silver Star cycle
Repeats the existing silver reflection and star animation every five seconds instead of ten, keeping the same 1.2-second sweep and gentle star transitions. Star remains visible between sweeps; reduced-motion fallback unchanged. No clinical or database changes.

## V0.5.22 — deeper tactile glass
Ward and bed tiles now have a six-pixel raised edge, enhanced top reflection and five-pixel press travel. Primary buttons and OPD Add more gain matching proportional depth. Row spacing allows the raised edges to remain visible. Existing selected-ward treatment, pain severity colours, touch target sizes and accessibility preferences are retained. CSS presentation only; no database, access control, or clinical workflow changes. The frozen Glass UI V1.0 archive is unchanged.

## V0.5.23 — muted clinical glass legend
The six bed severity legend labels (0, 1–3, 4–6, 7+, Pending, Vacant) now fill a single full-width equal-column grid. Occupied bed tiles and legend use coordinated muted sage, sand, peach, rose and slate with dark readable text, keeping numeric severity labels and tactile edges. No severity thresholds, clinical logic, permissions or data changed.

## V0.5.24 — original clinical colours and tactile navigation
Restores the exact pre-V0.5.23 clinical bed and legend palette and colour-specific depth edges. Retains six equal full-width horizontal legend cells. All four Back/Dashboard buttons use the existing raised glass treatment with six-pixel depth and five-pixel press travel. No navigation handlers, clinical logic, data or access changes. Frozen design archive untouched.

## V0.5.25 — luminous emerald glass
Zero-pain bed tiles and legend use a bright emerald gradient with a light reflective top, deep green raised edge and dark readable text. Other pain bands, full-width legend, navigation and tactile press effects remain unchanged. CSS only; no clinical or database changes.

## V0.5.26 — approved Classic iOS clinical glass
Applies the selected Option 1 palette: green #34c759, yellow #ffcc00, orange #ff9500 and red #ff3b30, with the preview's gradient endpoints and coordinated raised edges. Severe white text has a subtle dark shadow for readability. Six equal legend cells, tactile Back controls, reduced-motion support and all clinical thresholds unchanged. No database or permission changes.

## V0.5.27 — dashboard troubleshooting preview
Approved Doctor accounts can open the isolated four-role synthetic demonstration from My account settings in a separate browser tab. The existing preview build has no database binding or staff credentials, and only sample records. No live role switching, additional clinical access, account changes or HOD permissions. Build and deploy the static preview independently using `node preview/build.mjs` and `wrangler deploy --config wrangler.preview.toml`.

## V0.5.28 — live dashboard only
Removes the external synthetic demonstration link and associated styling from live account settings. The existing Doctor clinical overview continues to use actual authenticated API data. The standalone preview build remains isolated for development; no preview controls or sample records are introduced into live staff access. No authorization, database, or clinical workflow changes.

## V0.5.29 — tinted sex selection
Registration Male and Female choices use blue and pink raised glass buttons with stronger selected tint, checkmark and tactile press effect. Existing M/F values, required selection, registration API and all stored records remain unchanged.

## V0.5.30 — save and start assessment
Doctor, Counsellor and OT registration offers Save only or Save & start assessment as the current role. HOD retains registration only. Both buttons are disabled during a single save; after successful registration the shared data is refreshed and the returned admission ID opens the normal assessment verification screen. A saved registration is not repeated if refresh fails. No changes to identity verification, role permissions, server endpoints or database.

## V0.5.31 — simplified in-app Read Me
Removed HOD-specific onboarding, approval, supervision and administrative instructions from the user-facing guide. Retained clinical instructions, general privacy/access guidance and discharge workflow, with consecutive section numbering. No changes to staff approval, authentication, clinical permissions or database.

## V0.5.32 — staff average assessment duration
HOD staff profiles show each clinical staff member's arithmetic mean start-to-save duration over all retained valid completed assessments (not merely the latest 100). Each assessment, including a reassessment, counts once. Unfinished/non-completed visits and invalid or reversed timestamps are excluded. Completed visits shorter than 50% of that account's personal mean are labeled Minimal time in bold red only after five valid completed assessments. This is a descriptive review signal, not a clinical time standard or proof of inadequate care. Existing HOD access restrictions and timing-review rules are unchanged. No migration.

## V0.5.33 — developer attribution
Display (Developer) beside the existing amansi Doctor account in the staff list. No role, account or permission changes.

## V0.5.34 — View work action
The existing staff profile link now presents View work as a compact raised glass action with bold text, hover, pressed and keyboard-focus states. The original full-row profile button remains the only interactive control; no access or workflow changes.

## V0.5.35 — recent activity and ward selector
Apply migration 0012 before deploying. Visible authenticated clients send a session-scoped heartbeat on entry, focus and every 45 seconds; the server throttles writes to at most once per 30 seconds per session. Existing HOD-only staff list returns green when an approved, nonremoved account has a valid session with a heartbeat less than two minutes old, grey otherwise. Expired/revoked sessions do not count. No patient data, location, or activity history is captured by presence; only the latest check-in per session. Existing sessions start offline until the updated client checks in. The dashboard and registration ward selectors retain native dropdown behavior with raised glass styling.

## V0.5.36 — rectangular ward selector
Dashboard and registration ward selectors now use a single rectangular glass surface with a 6px corner radius and vertical gradient. Native selection, raised bottom edge and press feedback are unchanged. No functional or database changes.

## V0.5.37 — cylindrical ward selector
Both native ward selectors now use a single continuous capsule silhouette, with matching rounded raised edge and no rectangular outer frame. Native dropdown, focus and press feedback remain unchanged. Styling only; no database or permission changes.

## V0.5.38 — distinct OPD and ward counselling assignments
Apply migration 0013 after 0012 and before deployment. New counsellors register as OPD Counsellor or Ward Counsellor. The server retains the existing Counsellor clinical discipline for scoring and historical records, and enforces the separately stored area for patient data, ward catalogue, registration, OPD slot creation and visit start/finish. Existing counsellors remain unassigned with their existing access until the HOD explicitly assigns an area from their staff profile; changing area ends their sessions, requiring sign-in again. History remains tied to original staff IDs and visits are labeled by their admission location. The HOD dashboard displays separate progress denominators for OPD and inpatient counselling, and counts all applicable disciplines per patient (three, not four). The HOD dashboard online capsule opens staff accounts and uses the existing recent-activity count; other staff see their own verified check-in status. No clinical scoring changes or patient record migration.

V0.5.38 includes a local authenticated API integration regression for both counselling areas, cross-area access denial, reassignment/session invalidation, historical attribution and presence/logout.

## V0.5.39 — online dots beside names
Replaces the HOD online count capsule with individual care-team presence dots beside the progress labels. Green means at least one approved assigned member of that team has a recent authenticated heartbeat; grey means no recent check-in or no assigned member. Unassigned counsellors are not attributed to either area. The dots open the staff list, whose presence indicators now follow the names. All signed-in staff also see their own recent-check-in dot beside their header identity. Existing refresh intervals and access controls are unchanged.

## V0.5.40 — green-only presence
Show a green dot only for a verified recent check-in. Hide offline, unassigned and unavailable presence indicators completely in staff lists, care-team progress and the personal header. No presence policy or permission changes.

## V0.5.41 — internal staff inbox
Apply migration 0014 after 0012 and 0013 before deploying. A header envelope opens Inbox, Sent and New message. Only approved signed-in staff can communicate with other approved staff, including HOD. Messages are scoped to sender/recipient; HOD has no automatic access to others' mailboxes. Recipients can mark read or reply, unread count polls every 15 seconds while visible, older messages paginate. Messages are plain text, limited to 1500 characters, stored in the AASHRAY D1 database, and cleared from client memory on sign-out. Sending is rate limited and retry-safe. No attachments, external delivery, push notifications, broadcast or patient-record linkage. Intended for non-sensitive staff coordination only, not urgent clinical communication. Existing PIN authentication is not MFA and messages are not end-to-end encrypted. No changes to PEWS or clinical records.

## V0.5.42 — floating inbox count
The unread badge floats above the upper-right corner of the 44px Inbox button. The envelope remains centered at 23px; the badge is absolutely positioned and does not consume layout space. Zero unread count remains hidden. Styling only.

## V0.5.47 — Fourth Floor expansion
Migration 0015 adds numbered beds 16–25 to Fourth Floor and updates its capacity to 25. Total inpatient beds become 81 (plus separate OPD slots). Existing patients, admissions, visits, staff accounts and other wards are untouched. Apply the migration to the existing AASHRAY staff database before deployment. Never rerun first-install provisioning or change PEWS.

## V0.5.48 — HOD timing acknowledgement
Apply migration 0016. Okay acknowledges the currently displayed timing patterns for the signed-in HOD, clears their red badge, and retains reviewed details for the current day. New short visits generate new pattern keys and can trigger the badge again. Clinical visits and detection thresholds are unchanged.

## V0.5.49 — Resident read-only access
Apply migration 0017 before deploying. Residents register on the common link or /resident using name, username and PIN, and await HOD approval. Approved Residents can view active patients' ward/bed, pain status, age/sex and Doctor pain history only; no CR numbers, notes, plans, archives, clinical writes, messaging or administration. Existing staff account constraints are preserved by storing Resident approval separately from the underlying always-pending legacy account; old Workers cannot authenticate residents. HOD can approve, revoke or remove them using the existing Staff accounts panel. Removed the requested legacy/review wording from timing alerts; detection is unchanged.

## V0.5.50 — HOD Smart Analysis
One entry on the HOD home page opens a separate glass-style dashboard with Overview, Staff work and Child progress. Today uses IST; cohort includes active patients and those discharged today, filtered by ward. Counts distinguish distinct admission records with a completed visit, total completed visits and non-completed outcomes. Staff grouping uses stable account IDs when available and unlinked names only for legacy entries. Pain colors use the latest recorded Doctor assessment today, including pending and yellow. Pain trends compare the first earlier valid score today or the last earlier valid score and only classify change for the same scale. Child/caregiver distress and mobility compare exact documented descriptive categories; no composite stress score or treatment-effect claim. Staff notes and plans are available under expandable details. No database migration; HOD data alone receives stable visit/staff identifiers. Existing clinical flows and Resident restrictions unchanged.

## V0.5.51 — Smart Analysis percentages
Adds overall daily patient–discipline assessment coverage, all-three-disciplines coverage, and team-specific coverage (Doctor/OT: selected patient cohort; OPD/Ward Counsellor: respective area). Counts use distinct patients with at least one completed assessment today, not repeat visits. Staff percentages use completed visits divided by all recorded outcomes, not individual quotas; pain distributions and outcome charts use their displayed cohort. Empty denominators show a dash. No schema change.

## V0.5.52 — Today / Yesterday in Smart Analysis
Date selector uses the server's IST day and recalculates all tabs from retained admissions and assessments on the selected date. Patients admitted later or discharged before the date are excluded. Later assessments do not influence historical outcomes. Yesterday lists recorded staff activity rather than assuming today's roster was on duty. Permanently deleted records cannot be reconstructed. Cleaner progress bars emphasize percentage, with counts below. No database migration.

## V0.5.53 — Developer ordering and pain improvement
The existing designated developer account is labelled Dr. Aman Singh (Developer) and displayed last in staff accounts, Smart Analysis and recipient lists. Developer-only presence does not indicate clinical Doctor availability. When no clinical work is recorded, the Smart Analysis row displays an app-development reference instead of zero performance metrics. Clinical records and permissions are unchanged. Child progress includes Pain improved / relieved for comparable same-scale reductions, with a zero score labelled relieved. Both dates supported. No migration.

## V0.5.54 — Developer ordering correction
Staff Work now recognizes the designated developer by the existing account login or exact normalized Doctor display name (including full-name variant and legacy visit display strings). The final rendering explicitly places developer rows after all clinical staff. Previously loaded identity information is retained for historical attribution if the staff refresh fails; stale roster data is not used to infer zero clinical activity. No changes to clinical records or permissions; no migration.
