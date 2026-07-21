param(
  [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\.deploy-temp')
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$package = Get-Content -Raw (Join-Path $projectRoot 'package.json') | ConvertFrom-Json
$outputRoot = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $outputRoot | Out-Null
$archive = Join-Path $outputRoot "neuribrain-watch-$($package.version).tar.gz"

Push-Location $projectRoot
try {
  $npm = (Get-Command npm.cmd -ErrorAction Stop).Source
  & $npm run build
  if ($LASTEXITCODE -ne 0) { throw 'Le build des assets a échoué.' }
  $entries = @(
    'package.json', 'package-lock.json', 'README.md', '.env.example', 'server.mjs',
    'src', 'public', 'deploy/install',
    'scripts/update-geo-db.mjs', 'scripts/import-legacy.mjs', 'scripts/reclassify-events.mjs',
    'scripts/watch-access.mjs'
  )
  & tar.exe -czf $archive @entries
  if ($LASTEXITCODE -ne 0) { throw 'La création de l’archive a échoué.' }
} finally {
  Pop-Location
}

$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
Write-Host "Archive prête : $archive"
Write-Host "SHA-256       : $hash"
