# Install the release in a fresh Codex home, then exercise the installed copy.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Archive,
    [Parameter(Mandatory)][string]$CodexExe
)
$ErrorActionPreference = 'Stop'
$codexBinary = (Resolve-Path -LiteralPath $CodexExe).Path
$bundle = (Resolve-Path -LiteralPath $Archive).Path
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('gbf-player-' + [guid]::NewGuid().ToString('N'))
$market = Join-Path $testRoot 'player marketplace'
$testHome = Join-Path $testRoot 'codex'
$workspace = Join-Path $testRoot 'player workspace'
New-Item -ItemType Directory -Path $market,$testHome,$workspace | Out-Null
tar.exe -xf $bundle -C $market
if ($LASTEXITCODE) { throw 'ZIP extraction failed' }
$previousCodexHome = $env:CODEX_HOME
Push-Location $workspace
try {
    $env:CODEX_HOME = $testHome
    & $codexBinary plugin marketplace add $market
    if ($LASTEXITCODE) { throw 'Marketplace registration failed' }
    & $codexBinary plugin add gbf-helper@gbf-helper-players
    if ($LASTEXITCODE) { throw 'Installation failed' }
    $inventory = & $codexBinary plugin list -m gbf-helper-players --json | ConvertFrom-Json
    $item = @($inventory.installed | Where-Object { $_.name -eq 'gbf-helper' -and $_.enabled })
    if ($item.Count -ne 1) { throw 'Expected exactly one enabled player plugin' }
    $installed = Join-Path $testHome "plugins/cache/gbf-helper-players/gbf-helper/$($item[0].version)"
    & (Join-Path $installed 'runtime/node.exe') (Join-Path $PSScriptRoot 'smoke.mjs') $codexBinary $installed
    if ($LASTEXITCODE) { throw 'Installed plugin smoke test failed' }
} finally {
    Pop-Location
    $env:CODEX_HOME = $previousCodexHome
    Write-Output "Test environment: $testRoot"
}
