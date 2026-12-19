# Run on demand in Windows PowerShell or pwsh.
[CmdletBinding()]
param([switch]$Apply)

$ErrorActionPreference = 'Stop'
$market = 'gbf-helper-players'
$selector = "gbf-helper@$market"
$repo = 'ryo4clovers/gbf_helper'
$cli = (Get-Command codex.cmd,codex.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (!$cli) { throw 'Codex CLI is required.' }

function Get-InstalledPlayer {
    $json = & $cli plugin list -m $market --json
    if ($LASTEXITCODE) { throw 'Could not read the Codex plugin inventory.' }
    $players = @(($json -join "`n" | ConvertFrom-Json).installed | Where-Object {
        $_.pluginId -eq $selector -and $_.installed -and $_.enabled
    })
    if ($players.Count -ne 1) { throw 'Expected one enabled GBF Helper player plugin.' }
    return $players[0]
}

function Install-Player {
    & $cli plugin add $selector | Out-Host
    if ($LASTEXITCODE) { throw 'Codex could not install the player plugin.' }
}

$mutex = [Threading.Mutex]::new($false, 'Local\GBFHelperPlayerUpdate')
$locked = $false
try {
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Another GBF Helper update is in progress.' }
    $player = Get-InstalledPlayer
    $current = $player.version
    $core = '(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)'
    if ($current -cnotmatch "^($core)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$") { throw "Unsupported installed version: $current" }
    $installedCore = [version]$Matches[1]
    $installedPre = ($current -split '\+')[0].Contains('-')
    $result = [ordered]@{ status=''; installed=$current; latest=$null }
    try {
        $release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{'User-Agent'='GBF-Helper-Updater'}
    } catch {
        if ($null -eq $_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 404) { throw }
        $result.status = 'no-stable-release'
        return [pscustomobject]$result
    }
    if ($release.draft -or $release.prerelease -or $release.tag_name -cnotmatch "^v($core)(\+[0-9A-Za-z.-]+)?$") {
        throw 'Unexpected stable release metadata.'
    }
    $latestCore = [version]$Matches[1]
    $version = $release.tag_name.Substring(1)
    $result.latest = $version
    if ($installedCore -gt $latestCore) { $result.status='installed-ahead' }
    elseif ($installedCore -eq $latestCore -and !$installedPre) { $result.status='current' }
    else { $result.status='available' }
    if (!$Apply -or $result.status -ne 'available') { return [pscustomobject]$result }

    $name = "gbf-helper-$version-win-x64.zip"
    $asset = @($release.assets | Where-Object name -CEQ $name)
    if ($asset.Count -ne 1 -or $asset[0].digest -notmatch '^sha256:[a-f0-9]{64}$') { throw "Missing ZIP or SHA-256: $name" }
    $source = Get-Item -LiteralPath $player.source.path
    $marketRoot = $source.Parent.Parent.FullName
    $descriptor = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $marketRoot '.agents/plugins/marketplace.json') | ConvertFrom-Json
    $previous = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $source.FullName '.codex-plugin/plugin.json') | ConvertFrom-Json
    if ($player.source.source -ne 'local' -or $source.Name -ne 'gbf-helper' -or $source.Parent.Name -ne 'plugins' -or
        $descriptor.name -ne $market -or $previous.name -ne 'gbf-helper' -or $previous.version -ne $current -or
        ($source.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Expected the registered player distribution folder.' }

    $id = [guid]::NewGuid().ToString('N')
    $archive = Join-Path ([IO.Path]::GetTempPath()) "gbf-helper-$id.zip"
    $stage = (New-Item -ItemType Directory -Path (Join-Path $marketRoot ".gbf-update-$id")).FullName
    $backup = Join-Path $stage 'previous'
    $candidate = Join-Path $stage 'plugins/gbf-helper'
    try {
        $tag = [uri]::EscapeDataString($release.tag_name)
        $assetName = [uri]::EscapeDataString($name)
        Invoke-WebRequest -UseBasicParsing "https://github.com/$repo/releases/download/$tag/$assetName" -OutFile $archive
        if ("sha256:$((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash)" -ne $asset[0].digest) { throw 'ZIP digest mismatch.' }
        tar.exe -xf $archive -C $stage plugins/gbf-helper
        if ($LASTEXITCODE) { throw 'Could not extract the player plugin.' }
        $manifest = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $candidate '.codex-plugin/plugin.json') | ConvertFrom-Json
        if ($manifest.name -ne 'gbf-helper' -or $manifest.version -cne $version) { throw 'ZIP plugin version mismatch.' }
        [IO.Directory]::Move($source.FullName, $backup)
        try {
            [IO.Directory]::Move($candidate, $source.FullName)
            Install-Player
            if ((Get-InstalledPlayer).version -cne $version) { throw 'Version check after installation failed.' }
            $codexDir = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $env:USERPROFILE '.codex' }
            $cached = Join-Path $codexDir "plugins/cache/$market/gbf-helper/$version/.codex-plugin/plugin.json"
            if ((Get-Content -Raw -Encoding UTF8 -LiteralPath $cached | ConvertFrom-Json).version -cne $version) { throw 'Installed cache version mismatch.' }
        } catch {
            if ([IO.Directory]::Exists($source.FullName)) { [IO.Directory]::Move($source.FullName, $candidate) }
            [IO.Directory]::Move($backup, $source.FullName)
            Install-Player
            throw
        }
        $result.status = 'updated'
        $result.previous = $current
        $result.installed = $version
    } finally {
        if ([IO.File]::Exists($archive)) { [IO.File]::Delete($archive) }
        # Keep the previous copy if rollback itself failed.
        $expected = [IO.Path]::GetFullPath((Join-Path $marketRoot ".gbf-update-$id"))
        if ($stage -eq $expected -and ($result.status -eq 'updated' -or !(Test-Path -LiteralPath $backup))) {
            Remove-Item -LiteralPath $stage -Recurse -Force
        }
    }
    [pscustomobject]$result
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
