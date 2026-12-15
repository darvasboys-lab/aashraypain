$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Invoke-Wrangler {
  & npx.cmd --yes wrangler@4 @args
  if ($LASTEXITCODE -ne 0) { throw 'Wrangler failed. Stop and review output.' }
}
if ((git remote get-url origin) -notmatch 'github.com[:/]darvasboys-lab/aashraypain(\.git)?$') { throw 'Wrong repository' }
if (Test-Path .\wrangler.hosted.toml) { throw 'Hosted config already exists. First deployment only; do not recreate resources.' }
& node --test tests/local.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
Invoke-Wrangler whoami
$account = (Read-Host 'Enter the Cloudflare account ID from whoami (existing PEWS account)').Trim()
if ($account -notmatch '^[a-fA-F0-9]{32}$') { throw 'Invalid account ID' }
$env:CLOUDFLARE_ACCOUNT_ID = $account
Write-Host 'Confirm in Cloudflare dashboard that Worker pgich-aashray-demo and D1 pgich-aashray-demo-db do NOT exist.'
if ((Read-Host 'Type CREATE-AASHRAY to create only these new resources') -cne 'CREATE-AASHRAY') { throw 'Cancelled' }
$listing = @(Invoke-Wrangler d1 list --json | Out-String | ConvertFrom-Json)
if (@($listing | Where-Object { $_.name -eq 'pgich-aashray-demo-db' }).Count -ne 0) { throw 'D1 already exists; stop' }
Invoke-Wrangler d1 create pgich-aashray-demo-db --location apac --update-config=false
$listing = @(Invoke-Wrangler d1 list --json | Out-String | ConvertFrom-Json)
$dbs = @($listing | Where-Object { $_.name -eq 'pgich-aashray-demo-db' })
if ($dbs.Count -ne 1) { throw 'Cannot uniquely identify the newly created D1' }
$db = $dbs[0].uuid
if ($db -notmatch '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$') { throw 'Invalid D1 ID' }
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
