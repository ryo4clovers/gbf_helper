# Verify the archive itself against the approved source images.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Archive)
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot '../../apps/connector/af-images.json'
$approved = (Get-Content -Raw -Encoding utf8 -LiteralPath $source | ConvertFrom-Json).files
$expected = @($approved.psobject.Properties.Name | ForEach-Object { "connector/af-assets/$_" })
$brand = (Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $PSScriptRoot "../../assets/brand/manifest.json") | ConvertFrom-Json).connector
$expected += @($brand | ForEach-Object { "connector/$_" })
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $images = @($zip.Entries | Where-Object { $_.FullName -match '^connector/.+\.(png|jpe?g|webp|svg|gif|ico|avif)$' })
    if (Compare-Object -CaseSensitive $expected @($images.FullName)) { throw "Unexpected image set in $Archive" }
    foreach ($entry in $images) {
        if ($brand -ccontains $entry.Name) {
            $expectedHash = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot "../../assets/brand/$($entry.Name)")).Hash.ToLowerInvariant()
        } else {
            $name = $entry.FullName.Substring('connector/af-assets/'.Length)
            $expectedHash = $approved.$name
        }
        $stream = $entry.Open()
        try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
        finally { $stream.Dispose() }
        if ($hash -cne $expectedHash) { throw "Image checksum mismatch: $($entry.FullName)" }
    }
    if (!$zip.GetEntry('connector/manifest.json')) { throw 'Missing unpacked extension manifest' }
    Write-Output "Confirmed $($images.Count) approved Connector images in $Archive"
} finally {
    $sha.Dispose()
    $zip.Dispose()
}
