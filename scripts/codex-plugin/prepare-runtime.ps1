# Use the same pinned Node.js runtime in a checkout and in the player bundle.
[CmdletBinding()]
param(
    [string]$Destination = (Join-Path $PSScriptRoot '../../runtime'),
    [string]$NodeArchive
)
$ErrorActionPreference = 'Stop'
$nodeRelease = 'node-v24.15.0-win-x64'
$nodeHash = 'cc5149eabd53779ce1e7bdc5401643622d0c7e6800ade18928a767e940bb0e62'
if (!$NodeArchive) {
    $NodeArchive = Join-Path ([IO.Path]::GetTempPath()) "$nodeRelease.zip"
    if (!(Test-Path -LiteralPath $NodeArchive)) {
        Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/v24.15.0/$nodeRelease.zip" -OutFile $NodeArchive
    }
}
if ((Get-FileHash -LiteralPath $NodeArchive -Algorithm SHA256).Hash -ne $nodeHash) { throw 'Unexpected Node.js release checksum' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Directory]::CreateDirectory($Destination) | Out-Null
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $NodeArchive).Path)
try {
    foreach ($name in 'node.exe','LICENSE') {
        $entry = $zip.GetEntry("$nodeRelease/$name")
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $Destination $name),$true)
    }
} finally { $zip.Dispose() }
