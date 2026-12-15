param([string]$PewsRepo = "$HOME\PEWS-V101-Fast")
$ErrorActionPreference = 'Stop'
$commit = '6a3d32f529169af8cc53c36bb19c3a48647efb3b'
$source = 'https://github.com/darvasboys-lab/PWES-Scoring-.git'
$branch = 'feature/pews-v102-nurse-onboarding-20261212'
$root = $PSScriptRoot
$target = Join-Path $root 'pews-reference'
if (Test-Path $target) { throw 'Reference directory already exists; move it aside before importing.' }
# Read from existing local Git objects. If missing, use a separate temporary clone, never modify the existing PEWS worktree.
$tmp = $null
try {
  $available = $false
  if (Test-Path $PewsRepo) {
    & git -C $PewsRepo cat-file -e "$commit^{commit}" 2>$null
    $available = $LASTEXITCODE -eq 0
  }
  if (-not $available) {
    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('pews-reference-' + [guid]::NewGuid())
    & git clone --depth 1 --single-branch --branch $branch $source $tmp
    if ($LASTEXITCODE -ne 0) { throw 'Could not clone PEWS reference.' }
    $PewsRepo = $tmp
    & git -C $PewsRepo cat-file -e "$commit^{commit}"
    if ($LASTEXITCODE -ne 0) { throw 'Pinned commit not present. Do not import a different revision.' }
  }
  $archive = Join-Path ([System.IO.Path]::GetTempPath()) ('pews-' + [guid]::NewGuid() + '.zip')
  & git -C $PewsRepo archive --format=zip "--output=$archive" $commit -- prototype/static cloudflare/scripts/build-style-bundle.cjs cloudflare/src cloudflare/tests docs README.md
  if ($LASTEXITCODE -ne 0) { throw 'Reference archive failed.' }
  Expand-Archive -LiteralPath $archive -DestinationPath $target
  Remove-Item -LiteralPath $archive
  Set-Content -LiteralPath (Join-Path $target 'SOURCE-COMMIT.txt') -Value $commit
  Write-Host 'Pinned PEWS reference imported outside public assets. No PEWS app or database was modified.'
} finally { if ($tmp -and (Test-Path $tmp)) { Remove-Item -LiteralPath $tmp -Recurse -Force } }
