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
$runtime = Join-Path $plugin 'runtime'
$marketConfig = Join-Path $market '.agents/plugins'
& (Join-Path $PSScriptRoot 'prepare-runtime.ps1') -Destination $runtime -NodeArchive $NodeArchive
New-Item -ItemType Directory -Path $marketConfig | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'marketplace.json') -Destination $marketConfig
# tools/ also contains developer utilities. Package only the player entry points.
$playerFiles = @(
    '.codex-plugin/plugin.json'
    '.mcp.json'
    'skills/gbf-helper/SKILL.md'
    'skills/gbf-helper-update/SKILL.md'
    'skills/gbf-helper-update/scripts/update.ps1'
    'package.json'
    'pnpm-lock.yaml'
    'pnpm-workspace.yaml'
    'user/README.md'
    'tools/notices.mjs'
    'tools/convert-deck.mjs'
    'tools/install-drive-images.ps1'
    'packages/ui/helper-theme.css'
    'packages/ui/helper-theme.js'
    'assets/brand/manifest.json'
)
$brand = Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $root 'assets/brand/manifest.json') | ConvertFrom-Json
foreach ($file in ($brand.web.psobject.Properties.Value | Sort-Object -Unique)) {
    if ($file -cnotmatch '^(?:[\w-]+/)*[\w-]+\.(svg|png|ico)$') { throw "Invalid brand asset: $file" }
    $playerFiles += "assets/brand/$file"
}

# Only tracked player data, static pages and runtime modules. Do not copy local caches.
$files = git -C $root -c core.quotepath=false ls-files -- knowledge docs/history/notice-archive data/README.md data/catalog data/examples data/sources apps/web packages
if ($LASTEXITCODE) { throw 'Could not enumerate distribution data' }
$runtimeFiles = $files | Where-Object {
    $_ -match '^(knowledge|docs/history/notice-archive|data)/.+\.(md|json)$' -or
    $_ -match '^apps/web/[^/]+/(index\.html|styles\.css)$' -or
    $_ -match '^packages/(calculator|battle|storage|shared|artifacts)/.+\.(js|mjs)$' -or
    $_ -eq 'packages/artifacts/af-score-catalog.json'
}
foreach ($file in ($playerFiles + $runtimeFiles)) {
    $dest = Join-Path $plugin $file
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest)) | Out-Null
    [IO.File]::Copy((Join-Path $root $file),$dest)
}
& (Join-Path $runtime 'node.exe') (Join-Path $root 'node_modules/typescript/bin/tsc') -p (Join-Path $root 'tsconfig.json') --outDir (Join-Path $plugin 'dist')
if ($LASTEXITCODE) { throw 'TypeScript compilation failed' }
& (Join-Path $runtime 'node.exe') (Join-Path $root 'node_modules/tsc-alias/dist/bin/index.js') -p (Join-Path $root 'tsconfig.json') --outDir (Join-Path $plugin 'dist')
if ($LASTEXITCODE) { throw 'Workspace import resolution failed' }
Push-Location $root
try {
    pnpm.cmd run build:web
    if ($LASTEXITCODE) { throw 'UI compilation failed' }
    Copy-Item -LiteralPath (Join-Path $root 'dist/calculator-ui') -Destination (Join-Path $plugin 'dist/calculator-ui') -Recurse
} finally { Pop-Location }
Push-Location $plugin
try {
    # The bundle stages only the root manifest, not the other projects in the shared lockfile.
    pnpm.cmd --filter . install --prod --frozen-lockfile --ignore-scripts --config.node-linker=hoisted
    if ($LASTEXITCODE) { throw 'Production dependency installation failed' }
} finally { Pop-Location }

$connector = Join-Path $market 'connector'
& (Join-Path $runtime 'node.exe') (Join-Path $PSScriptRoot 'stage-connector.mjs') $connector
if ($LASTEXITCODE) { throw 'Could not stage the Connector' }
$editorAssets = Join-Path $plugin 'apps/connector'
foreach ($document in 'LICENSE','LICENSE.en.md','NOTICE.md','TERMS.md','PRIVACY.md','SECURITY.md') {
    foreach ($destination in $plugin,$connector) {
        Copy-Item -LiteralPath (Join-Path $root $document) -Destination $destination
    }
}
[IO.Directory]::CreateDirectory($editorAssets) | Out-Null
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
