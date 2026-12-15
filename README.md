# PGICH AASHRAY V0.2 — local fictional-data starter

This is an independent development foundation, NOT a clinical app or an authorized remote deployment. Four synthetic children only. Never enter real clinical or staff data. The Worker rejects non-loopback hostnames; that is a development guard, not production authentication. Role switching is deliberately fictional. No existing PEWS configuration, database ID, credentials, cron, patient data or live endpoints are copied. No remote database has been provisioned.

## Run on Windows PowerShell
From the repository folder:

```powershell
node --version
node --test tests/local.test.mjs
npx.cmd --yes wrangler@4.164.0 d1 migrations apply pgich-aashray-demo --local
npx.cmd --yes wrangler@4.164.0 dev --local --ip 127.0.0.1 --port 8787
```

Open http://127.0.0.1:8787. Use only fictional identifier cards. Data persists locally. Keep `.wrangler` local state out of Git. Node 22+ is required for the SQLite test adapter. Tests use actual SQLite with a small D1 adapter, not the Cloudflare runtime.

## Reuse PEWS rather than rewrite it
Source: darvasboys-lab/PWES-Scoring-, branch feature/pews-v102-nurse-onboarding-20261212, verified commit 6a3d32f529169af8cc53c36bb19c3a48647efb3b. Verified V102 includes the V100 combined CSS bundle (19 layers), Airbnb pearl-white palette, champagne-gold header, onboarding and compact mobile UI. Selectively port these components; do not reuse PEWS clinical logic, database binding or demo authorization as production authentication.

## Next porting sequence
1. Port remembered onboarding, automatic home, approved staff identity, role authorization and ward preferences.
2. Port patient transfer, discharge, encounter history, approved retention and audit corrections. Add visit expiry, missed visits and idempotency; timestamps are not proof of bedside presence.
3. Port mini historical charts, HOD Smart Summary, mobile navigation, stylesheet optimization and browser regression tests.
4. Finalize approved pain age/fallback and sedation policy; obtain official FPS-R graphics and permissions. Counsellor and OT scoring and thresholds are pending. Missing data stays grey; no composite clinical score.
5. Only after review, create a new Worker pgich-aashray and a new D1 pgich-aashray-db in the existing Cloudflare account. Confirm approved data hosting, role permissions, encryption, independent backups and recovery. Leave PEWS untouched. No remote deployment until authorization and security tests are complete.

Clinical source basis: supplied pediatric pain protocol, AASHRAY presentation and HOD requirements. Clinical thresholds are draft until signed off. No identifiable patient records or credentials may be committed to this public repository.
