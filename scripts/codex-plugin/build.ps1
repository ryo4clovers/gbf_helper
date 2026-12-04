# Build a self-contained Windows x64 Codex marketplace from the release inputs.
[CmdletBinding()]
param([string]$OutputDirectory, [string]$NodeArchive)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$version = (Get-Content -Raw -Encoding utf8 (Join-Path $root 'plugins/gbf-helper/.codex-plugin/plugin.json') | ConvertFrom-Json).version
if (!$OutputDirectory) { $OutputDirectory = Join-Path $root "artifacts/codex/$version" }
$output = [IO.Path]::GetFullPath($OutputDirectory)
if (Test-Path -LiteralPath $output) { throw "Choose a new output directory: $output" }

$nodeRelease = 'node-v24.15.0-win-x64'
$nodeHash = 'cc5149eabd53779ce1e7bdc5401643622d0c7e6800ade18928a767e940bb0e62'
if (!$NodeArchive) {
    $NodeArchive = Join-Path ([IO.Path]::GetTempPath()) "$nodeRelease.zip"
    if (!(Test-Path -LiteralPath $NodeArchive)) {
        Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/v24.15.0/$nodeRelease.zip" -OutFile $NodeArchive
    }
}
if ((Get-FileHash -LiteralPath $NodeArchive -Algorithm SHA256).Hash -ne $nodeHash) { throw 'Unexpected Node.js release checksum' }

$market = Join-Path $output 'marketplace'
$plugin = Join-Path $market 'plugins/gbf-helper'
$server = Join-Path $plugin 'mcp-server'
$runtime = Join-Path $plugin 'runtime'
$marketConfig = Join-Path $market '.agents/plugins'
New-Item -ItemType Directory -Path $marketConfig,$server,$runtime | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'marketplace.json') -Destination $marketConfig
foreach ($entry in '.codex-plugin','.mcp.json','skills','tools') {
    Copy-Item -LiteralPath (Join-Path $root "plugins/gbf-helper/$entry") -Destination $plugin -Recurse -Force
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $NodeArchive).Path)
try {
    foreach ($name in 'node.exe','LICENSE') {
        $entry = $zip.GetEntry("$nodeRelease/$name")
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $runtime $name))
    }
} finally { $zip.Dispose() }

# Only tracked distribution data is eligible. Local images and captured responses stay outside.
$files = git -C $root -c core.quotepath=false ls-files -- knowledge docs/history/notice-archive mcp-server/catalog mcp-server/web mcp-server/examples mcp-server/package.json mcp-server/package-lock.json
if ($LASTEXITCODE) { throw 'Could not enumerate distribution data' }
foreach ($file in $files) {
    if ($file -notmatch '\.(md|json|html|css|js)$') { continue }
    $dest = Join-Path $plugin $file
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest)) | Out-Null
    [IO.File]::Copy((Join-Path $root $file),$dest)
}
$source = Join-Path $root 'mcp-server'
& (Join-Path $runtime 'node.exe') (Join-Path $source 'node_modules/typescript/bin/tsc') -p (Join-Path $source 'tsconfig.json') --outDir (Join-Path $server 'dist')
if ($LASTEXITCODE) { throw 'TypeScript compilation failed' }
Push-Location $server
try {
    npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline
    if ($LASTEXITCODE) { throw 'Production dependency installation failed' }
} finally { Pop-Location }

$artifact = Join-Path $output "gbf-helper-$version-win-x64.zip"
tar.exe -a -cf $artifact -C $market .agents plugins
if ($LASTEXITCODE) { throw 'Could not create the marketplace ZIP' }
Write-Output $artifact
