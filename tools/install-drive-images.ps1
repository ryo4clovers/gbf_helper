# Install downloaded Drive images into the same Windows directory as the calculator.
[CmdletBinding(DefaultParameterSetName='Archive')]
param(
    [Parameter(Mandatory, ParameterSetName='Archive')][string]$Archive,
    [Parameter(Mandatory, ParameterSetName='Image')][string]$Image,
    [Parameter(Mandatory, ParameterSetName='Image')]
    [Parameter(ParameterSetName='Archive')]
    [ValidateSet('job','character','ability','bufficon','weapon','summon')][string]$Category
)
$ErrorActionPreference = 'Stop'
$root = if ($env:GBF_IMAGE_DIR) { [IO.Path]::GetFullPath($env:GBF_IMAGE_DIR) } else { Join-Path $env:LOCALAPPDATA 'GBFHelper/user/images' }
$categories = 'job','character','ability','bufficon','weapon','summon'
$limit = 1MB # Same per-image size and file types as localImageStore.
$seen = @{}
$counts = [ordered]@{ installed=0; unchanged=0; conflicts=0 }
$conflicts = [Collections.Generic.List[string]]::new()

function Install-ImageStream([string]$group, [string]$name, [IO.Stream]$stream, [long]$length) {
    if ($name -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_-]*\.(jpg|png)$' -or
        $name -match '^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])\.' -or $length -gt $limit -or $length -lt 4) {
        throw "Invalid image: $group/$name"
    }
    $key = "$group/$name"
    if ($seen.ContainsKey($key)) { throw "Duplicate image in archive: $key" }
    $seen[$key] = $true
    $buffer = [byte[]]::new([int]$length)
    $read = 0
    while ($read -lt $length) {
        $n = $stream.Read($buffer, $read, $length - $read)
        if ($n -eq 0) { throw "Incomplete image: $key" }
        $read += $n
    }
    if ($stream.ReadByte() -ne -1) { throw "Unexpected image size: $key" }
    if ($name.EndsWith('.png')) {
        $valid = $length -ge 12 -and [BitConverter]::ToString($buffer,0,8) -ceq '89-50-4E-47-0D-0A-1A-0A'
    } else {
        $valid = $buffer[0] -eq 255 -and $buffer[1] -eq 216 -and $buffer[-2] -eq 255 -and $buffer[-1] -eq 217
    }
    if (!$valid) { throw "Unexpected image format: $key" }
    $directory = [IO.Directory]::CreateDirectory((Join-Path $root $group))
    if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Redirected destination category: $group" }
    $destination = Join-Path $directory.FullName $name
    if (![IO.File]::Exists($destination)) {
        $temp = Join-Path $directory.FullName ([guid]::NewGuid().ToString('N') + '.part')
        try {
            [IO.File]::WriteAllBytes($temp, $buffer)
            try {
                [IO.File]::Move($temp, $destination)
                $counts.installed++
                return
            } catch [IO.IOException] { if (![IO.File]::Exists($destination)) { throw } }
        } finally { [IO.File]::Delete($temp) }
    }
    $existing = Get-Item -Force -LiteralPath $destination
    if ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Redirected destination image: $key" }
    $same = $false
    if ($existing.Length -eq $length) {
        $sha = [Security.Cryptography.SHA256]::Create()
        $local = $existing.OpenRead()
        try {
            $expected = [BitConverter]::ToString($sha.ComputeHash($buffer))
            $same = [BitConverter]::ToString($sha.ComputeHash($local)) -ceq $expected
        } finally { $local.Dispose(); $sha.Dispose() }
    }
    if ($same) { $counts.unchanged++ } else { $counts.conflicts++; $conflicts.Add($key) }
}

if ($PSCmdlet.ParameterSetName -eq 'Image') {
    $file = Get-Item -LiteralPath $Image
    $stream = $file.OpenRead()
    try { Install-ImageStream ($Category.ToLowerInvariant()) $file.Name $stream $file.Length }
    finally { $stream.Dispose() }
} else {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
    try {
        foreach ($entry in $zip.Entries) {
            $parts = $entry.FullName.Replace('\','/').Split('/')
            if ($entry.Name -notmatch '\.(png|jpg)$') { continue }
            # Place only a validated basename and category; never extract an archive path.
            $group = if ($parts.Count -gt 1) { $parts[-2] } else { $Category }
            if ($group -cnotin $categories -or ($Category -and $group -ne $Category)) { continue }
            $stream = $entry.Open()
            try { Install-ImageStream $group $parts[-1] $stream $entry.Length }
            finally { $stream.Dispose() }
        }
    } finally { $zip.Dispose() }
}
if (!$seen.Count) { throw 'No supported images matched the requested category.' }
[pscustomobject]@{ directory=$root; installed=$counts.installed; unchanged=$counts.unchanged
    conflicts=$counts.conflicts; preservedFiles=$conflicts.ToArray() } | ConvertTo-Json
