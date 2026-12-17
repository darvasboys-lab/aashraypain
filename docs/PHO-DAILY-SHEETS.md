# PHO daily Google Sheets export (opt-in)

The private AASHRAY Daily Analytics Register must be owned by the authorized PHO account. AASHRAY D1 remains authoritative. Only aggregate numeric reporting is transmitted; no patient name, CR, bed, visit notes, staff names, IDs, or credentials are exported. The Staff Performance tab is a team-level aggregate and active staff-group count, not a named individual staff register. Small aggregate groups may still be sensitive; obtain institutional authorization before enabling, restrict sharing and do not publish. Do not share the service-account key in chat, commit it, or grant it access to other files.

## One-time setup

1. In the PHO-controlled Google Cloud project, enable the Google Sheets API and create a dedicated service account (no project-level role needed for Sheets). Create a JSON key if permitted by institutional policy. Store it securely outside the repository.
2. In the PHO-owned spreadsheet, share only this file with the service account's client_email as Editor. Do not change general access from Restricted.
3. In the existing staff deployment checkout, pull main and run `node --test tests/daily-sheets.test.mjs`. Do not change the default local/demo config or PEWS.
4. Use the existing ignored wrangler.staff.toml for the staff Worker only. Under its existing [vars] section, add:
```toml
AASHRAY_SHEETS_ENABLED = "1"
AASHRAY_SHEETS_ID = "<verified PHO spreadsheet ID>"
```
Under [triggers], add these schedules (preserve any other existing triggers):
```toml
[triggers]
crons = ["45 18 * * *", "15 19 * * *", "15 20 * * *"]
```
All times UTC: 00:15, 00:45 and 01:45 IST. The job exports the previous IST day, beginning 17 Dec 2026; retry runs skip a completed day's sync log. No new migration. To disable set AASHRAY_SHEETS_ENABLED to "0" and remove only the export triggers.

5. Upload the JSON through a local terminal, never GitHub or chat:
```powershell
cd "$HOME\aashray-deploy"
Get-Content -Raw "C:\secure\aashray-sheets-key.json" | npx.cmd --yes wrangler@4.173.1 secret put AASHRAY_SHEETS_SERVICE_ACCOUNT --config wrangler.staff.toml
if ($LASTEXITCODE -ne 0) { throw "Secret upload failed" }
npx.cmd --yes wrangler@4.173.1 deploy --config wrangler.staff.toml
```
6. Verify the successful scheduled event and Sync Log date/status after the first run. If an error occurs, check Worker logs for status/error type and Google permissions. The job must never be switched to public sharing. No live OAuth or D1 write was tested during development.

## Register contract

Keep the seven export tab titles and exact header rows intact. The eighth tab Monthly Analysis is formula-based. Dates occupy fixed rows beginning 17 Dec 2026 (row 2); capacity 3,999 days. Do not sort or insert/delete rows in export tabs; use filter views or separate analysis sheets. Schema mismatch, occupied rows or duplicated dates fail closed. Writes use raw aggregate values in one API batch. Success is logged in the same batch and retries skip completed dates. No automatic historical backfill or revision of completed reports; later corrections or purges in D1 do not rewrite old aggregate snapshots. Monthly admission-days are sums of daily counts, not distinct children per month. Counts use the same selected-day clinical comparison logic as Smart Analysis, including current recorded ward and exclusion of unmatched scales.

Code is disabled by default; existing clinical UI, permissions and database are unchanged. Tests guard calculation parity and mock API behavior. Manual Sync Now UI is not included in this initial scheduled-export version.
