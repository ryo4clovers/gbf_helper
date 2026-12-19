# Build a self-contained Windows x64 Codex marketplace from the release inputs.
[CmdletBinding()]
param([string]$OutputDirectory, [string]$NodeArchive)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$version = (Get-Content -Raw -Encoding utf8 (Join-Path $root '.codex-plugin/plugin.json') | ConvertFrom-Json).version
if (!$OutputDirectory) { $OutputDirectory = Join-Path $root "artifacts/codex/$version" }
$output = [IO.Path]::GetFullPath($OutputDirectory)
if (Test-Path -LiteralPath $output) { throw "Choose a new output directory: $output" }

$market = Join-Path $output 'marketplace'
$plugin = Join-Path $market 'plugins/gbf-helper'
$server = Join-Path $plugin 'mcp-server'
$runtime = Join-Path $plugin 'runtime'
$marketConfig = Join-Path $market '.agents/plugins'
& (Join-Path $PSScriptRoot 'prepare-runtime.ps1') -Destination $runtime -NodeArchive $NodeArchive
New-Item -ItemType Directory -Path $marketConfig,$server | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'marketplace.json') -Destination $marketConfig
# tools/ also contains developer utilities. Package only the player entry points.
$playerFiles = @(
    '.codex-plugin/plugin.json'
    '.mcp.json'
    'skills/gbf-helper/SKILL.md'
    'skills/gbf-helper-update/SKILL.md'
    'skills/gbf-helper-update/scripts/update.ps1'
    'mcp-server/pnpm-lock.yaml'
    'mcp-server/pnpm-workspace.yaml'
    'user/README.md'
    'tools/notices.mjs'
    'tools/convert-deck.mjs'
    'tools/image-directory.mjs'
    'tools/network-recorder/helper-theme.css'
    'tools/network-recorder/clover-A-refined.svg'
    'tools/network-recorder/favicon16.png'
    'tools/network-recorder/favicon32.png'
    'tools/network-recorder/helper-theme.js'
    'tools/install-drive-images.ps1'
    'tools/af-inventory.mjs'
    'tools/af-score.mjs'
    'tools/af-score-catalog.json'
    'tools/af-native.mjs'
)

# Only tracked distribution data is eligible. Local images and captured responses stay outside.
$files = git -C $root -c core.quotepath=false ls-files -- knowledge docs/history/notice-archive mcp-server/catalog mcp-server/web mcp-server/examples mcp-server/package.json
if ($LASTEXITCODE) { throw 'Could not enumerate distribution data' }
foreach ($file in ($playerFiles + @($files -notmatch '^mcp-server/web/((app|actions|progress|artifacts|artifact-weights|battle)\.js$|(calculator|artifacts|battle|connector)/)' -match '\.(md|json|html|css|js)$'))) {
    $dest = Join-Path $plugin $file
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest)) | Out-Null
    [IO.File]::Copy((Join-Path $root $file),$dest)
}
$source = Join-Path $root 'mcp-server'
& (Join-Path $runtime 'node.exe') (Join-Path $source 'node_modules/typescript/bin/tsc') -p (Join-Path $source 'tsconfig.json') --outDir (Join-Path $server 'dist')
if ($LASTEXITCODE) { throw 'TypeScript compilation failed' }
Push-Location $source
try {
    pnpm.cmd run build:web
    if ($LASTEXITCODE) { throw 'Calculator compilation failed' }
    Copy-Item -LiteralPath (Join-Path $source 'dist/calculator-ui') -Destination (Join-Path $server 'dist/calculator-ui') -Recurse
} finally { Pop-Location }
Push-Location $server
try {
    pnpm.cmd install --prod --frozen-lockfile --ignore-scripts --config.node-linker=hoisted
    if ($LASTEXITCODE) { throw 'Production dependency installation failed' }
} finally { Pop-Location }

$connector = Join-Path $market 'connector'
& (Join-Path $runtime 'node.exe') (Join-Path $PSScriptRoot 'stage-connector.mjs') $connector
if ($LASTEXITCODE) { throw 'Could not stage the Connector' }
$editorAssets = Join-Path $plugin 'tools/network-recorder'
foreach ($entry in @('af-thumbnail.js', 'af-images.json', 'af-assets')) {
    Copy-Item -LiteralPath (Join-Path $connector $entry) -Destination $editorAssets -Recurse
}
$connectorArtifact = Join-Path $output "gbf-helper-connector-$version.zip"
tar.exe -a -cf $connectorArtifact -C $market connector
if ($LASTEXITCODE) { throw 'Could not create the Connector ZIP' }
$artifact = Join-Path $output "gbf-helper-$version-win-x64.zip"
tar.exe -a -cf $artifact -C $market .agents plugins connector
if ($LASTEXITCODE) { throw 'Could not create the marketplace ZIP' }
Write-Output $artifact
Write-Output $connectorArtifact
