param([string]$ResumeDatabaseId = '')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Invoke-Wrangler {
  & npx.cmd --yes wrangler@4.173.1 @args
  if ($LASTEXITCODE -ne 0) { throw 'Wrangler failed. Stop and review output.' }
}
if ((git remote get-url origin) -notmatch 'github.com[:/]darvasboys-lab/aashraypain(\.git)?$') { throw 'Wrong repository' }
if ((Test-Path .\wrangler.hosted.toml) -and -not $ResumeDatabaseId) { throw 'Hosted config already exists. Use explicit resume only after verifying the new database.' }
& node --test tests/local.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
Invoke-Wrangler whoami
$account = (Read-Host 'Enter the Cloudflare account ID from whoami (existing PEWS account)').Trim()
if ($account -notmatch '^[a-fA-F0-9]{32}$') { throw 'Invalid account ID' }
$env:CLOUDFLARE_ACCOUNT_ID = $account
# PowerShell 5.1 ConvertFrom-Json can emit an array as a single pipeline object.
# Enumerate it explicitly; never interpolate a collection into a database UUID.
function Get-AashrayDatabase {
  $raw = Invoke-Wrangler d1 list --json | Out-String
  $parsed = ConvertFrom-Json -InputObject $raw
  foreach ($entry in $parsed) {
    if ($entry -is [array]) { throw 'Unexpected nested database listing' }
    if ($entry.name -is [string] -and $entry.name -ceq 'pgich-aashray-demo-db') {
      $entry
    }
  }
}
$uuidPattern = '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'
if ($ResumeDatabaseId) {
  if ($ResumeDatabaseId -notmatch $uuidPattern) { throw 'Invalid resume UUID' }
  $matchesFound = @(Get-AashrayDatabase)
  if ($matchesFound.Count -ne 1 -or $matchesFound[0].uuid -isnot [string] -or $matchesFound[0].uuid -cne $ResumeDatabaseId) { throw 'Resume UUID does not match the unique named AASHRAY database in this account' }
  Write-Host 'Confirm Worker pgich-aashray-demo is not already deployed. Resume only the failed first deployment.'
  if ((Read-Host 'Type RESUME-AASHRAY to continue with only the verified AASHRAY database') -cne 'RESUME-AASHRAY') { throw 'Cancelled' }
} else {
  Write-Host 'Confirm in Cloudflare dashboard that Worker pgich-aashray-demo and D1 pgich-aashray-demo-db do NOT exist.'
  if ((Read-Host 'Type CREATE-AASHRAY to create only these new resources') -cne 'CREATE-AASHRAY') { throw 'Cancelled' }
  if (@(Get-AashrayDatabase).Count -ne 0) { throw 'D1 already exists; stop' }
  Invoke-Wrangler d1 create pgich-aashray-demo-db --location apac --update-config=false
  $matchesFound = @(Get-AashrayDatabase)
}
if ($matchesFound.Count -ne 1) { throw 'Cannot uniquely identify AASHRAY D1' }
$db = $matchesFound[0].uuid
if ($db -isnot [string] -or $db -notmatch $uuidPattern) { throw 'Invalid or non-scalar D1 ID' }
Write-Host "Verified AASHRAY-only D1: $db"

@"
name = "pgich-aashray-demo"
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
database_name = "pgich-aashray-demo-db"
database_id = "$db"
migrations_dir = "migrations"
"@ | Set-Content -Encoding ascii .\wrangler.hosted.toml
Invoke-Wrangler d1 migrations apply pgich-aashray-demo-db --remote --config wrangler.hosted.toml
Invoke-Wrangler d1 execute pgich-aashray-demo-db --remote --config wrangler.hosted.toml --command "SELECT COUNT(*) AS fictional_patients FROM patients"
$bytes = New-Object byte[] 24
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$password = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
$secretFile = Join-Path $env:TEMP ("aashray-secret-" + [guid]::NewGuid().ToString() + ".json")
try {
  @{ DEMO_PASSWORD = $password } | ConvertTo-Json -Compress | Set-Content -Encoding ascii $secretFile
  Invoke-Wrangler deploy --config wrangler.hosted.toml --secrets-file $secretFile
  Write-Host 'Save this DEMO password privately; do not send it in chat or commit it.'
  Write-Host "Username: aashray"
  Write-Host "Password: $password"
} finally { if (Test-Path $secretFile) { Remove-Item -LiteralPath $secretFile -Force } }
Write-Host 'Use the HTTPS workers.dev URL printed above. Confirm signed-out access returns 401 and signed-in access shows four fictional patients.'
