# Creates an independent empty staff evaluation database. Does not delete or change any existing database.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Invoke-Wrangler {
  & npx.cmd --yes wrangler@4.173.1 @args
  if ($LASTEXITCODE -ne 0) { throw 'Wrangler failed. Stop and review output.' }
}
if ((git remote get-url origin) -notmatch 'github.com[:/]darvasboys-lab/aashraypain(\.git)?$') { throw 'Wrong repository' }
if (Test-Path .\wrangler.staff.toml) { throw 'Staff config already exists. Do not create or reset it again.' }
if (!(Test-Path .\wrangler.hosted.toml)) { throw 'Existing AASHRAY hosted config required to verify Cloudflare account' }
$old = Get-Content .\wrangler.hosted.toml -Raw
if ($old -notmatch '(?m)^\s*name\s*=\s*"pgich-aashray-demo"\s*$') { throw 'Wrong existing Worker' }
if ($old -notmatch '(?m)^\s*account_id\s*=\s*"([a-fA-F0-9]{32})"\s*$') { throw 'Missing verified account ID' }
$account = $Matches[1]
$env:CLOUDFLARE_ACCOUNT_ID = $account
& node --check public/app.js
if ($LASTEXITCODE -ne 0) { throw 'Syntax check failed' }
& node preview/build.mjs
if ($LASTEXITCODE -ne 0) { throw 'Preview build failed' }
$tests = @(Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { $_.FullName })
& node --test @tests
if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
Invoke-Wrangler whoami
function Find-StaffDatabase {
  $raw = Invoke-Wrangler d1 list --json | Out-String
  foreach ($entry in (ConvertFrom-Json -InputObject $raw)) {
    if ($entry.name -ceq 'pgich-aashray-staff-db') { $entry }
  }
}
if (@(Find-StaffDatabase).Count -ne 0) { throw 'Staff DB already exists. Stop; never reset an existing staff database.' }
Invoke-Wrangler d1 create pgich-aashray-staff-db --location apac --update-config=false
$found = @(Find-StaffDatabase)
if ($found.Count -ne 1) { throw 'Cannot uniquely identify staff D1' }
$db = $found[0].uuid
if ($db -isnot [string] -or $db -notmatch '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' -or $old.Contains($db)) { throw 'Invalid or reused database ID' }
@"
name = "pgich-aashray-staff"
main = "src/worker.mjs"
compatibility_date = "2026-11-07"
account_id = "$account"
workers_dev = true
preview_urls = false
[assets]
directory = "./public"
binding = "ASSETS"
run_worker_first = true
[vars]
AASHRAY_HOSTED_DEMO = "1"
[[d1_databases]]
binding = "DB"
database_name = "pgich-aashray-staff-db"
database_id = "$db"
migrations_dir = "migrations"
"@ | Set-Content -Encoding ascii .\wrangler.staff.toml
Invoke-Wrangler d1 migrations apply pgich-aashray-staff-db --remote --config wrangler.staff.toml
$sql = "SELECT (SELECT count(*) FROM patients) AS patients,(SELECT count(*) FROM admissions) AS admissions,(SELECT count(*) FROM visits) AS visits,(SELECT count(*) FROM audit_events) AS audit_events,(SELECT count(*) FROM admission_registration) AS registrations,(SELECT count(*) FROM staff_accounts) AS staff,(SELECT count(*) FROM staff_sessions) AS sessions,(SELECT count(*) FROM ward_beds) AS beds,(SELECT count(*) FROM ward_catalog) AS wards"
$raw = Invoke-Wrangler d1 execute pgich-aashray-staff-db --remote --config wrangler.staff.toml --command $sql --json | Out-String
$result = @(ConvertFrom-Json -InputObject $raw)
if ($result.Count -ne 1 -or !$result[0].success -or @($result[0].results).Count -ne 1) { throw 'Database verification failed' }
$row = $result[0].results[0]
foreach ($field in @('patients','admissions','visits','audit_events','registrations','staff','sessions')) {
  if ($null -eq $row.$field -or $row.$field -ne 0) { throw "Nonempty or unverified table: $field" }
}
if ($row.beds -ne 86 -or $row.wards -ne 7) { throw 'Bed catalogue mismatch' }
Write-Host "Verified clean database: 0 patient/staff records, 81 inpatient beds + 5 OPD slots, 7 sections"
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$key = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
$temp = Join-Path $env:TEMP ("aashray-staff-" + [guid]::NewGuid().ToString() + ".json")
try {
  @{ STAFF_AUTH_KEY = $key } | ConvertTo-Json -Compress | Set-Content -Encoding ascii $temp
  Invoke-Wrangler deploy --config wrangler.staff.toml --secrets-file $temp
} finally { if (Test-Path $temp) { Remove-Item -LiteralPath $temp -Force } }
Write-Host 'Staff evaluation deployment complete. Old AASHRAY and PEWS resources unchanged.'
Write-Host 'First HOD requires one-time verified administrator approval. Do not enter identifiable patient data before hospital approval.'
