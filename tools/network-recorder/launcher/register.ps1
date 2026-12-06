[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId,
    [string]$Checkout,
    [string]$CodexExe,
    [ValidateRange(1,65535)][int]$Port
)
$ErrorActionPreference = 'Stop'
$checkoutRoot = ''
if ($Checkout) { $checkoutRoot = (Resolve-Path -LiteralPath $Checkout).Path }
if ($checkoutRoot -and !(Test-Path -LiteralPath (Join-Path $checkoutRoot 'mcp-server/dist/webServer.js') -PathType Leaf)) {
    throw '指定したチェックアウトで npm.cmd run build --prefix mcp-server を実行してください。'
}
if ($CodexExe) { $CodexExe = (Resolve-Path -LiteralPath $CodexExe).Path }
if (!$Port) { $Port = if ($checkoutRoot) { 4174 } else { 4173 } }
$codexHomePath = if ($env:CODEX_HOME) { [IO.Path]::GetFullPath($env:CODEX_HOME) } else { Join-Path $env:USERPROFILE '.codex' }
$directory = Join-Path $env:LOCALAPPDATA 'GBFHelper/calculator-launcher'
[IO.Directory]::CreateDirectory($directory) | Out-Null
$utf8 = New-Object Text.UTF8Encoding($false)
foreach ($file in 'host.cmd','host.ps1','player-root.ps1','af-host.cmd','af-host.ps1') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $directory -Force
}
$config = @{ checkout = $checkoutRoot; codexExe = $CodexExe; codexHome = $codexHomePath; port = $Port }
[IO.File]::WriteAllText((Join-Path $directory 'config.json'), ($config | ConvertTo-Json), $utf8)
foreach ($hostSpec in @(
    @{ name = 'jp.gbfhelper.calculator'; script = 'host.cmd'; manifest = 'manifest.json' }
    @{ name = 'jp.gbfhelper.artifacts'; script = 'af-host.cmd'; manifest = 'af-manifest.json' }
)) {
    $manifest = @{ name = $hostSpec.name; description = 'GBF Helper Connector'; type = 'stdio'
        path = (Join-Path $directory $hostSpec.script); allowed_origins = @("chrome-extension://$ExtensionId/") }
    $manifestPath = Join-Path $directory $hostSpec.manifest
    [IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json), $utf8)
    $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Software\Google\Chrome\NativeMessagingHosts\$($hostSpec.name)")
    try { $key.SetValue('', $manifestPath) } finally { $key.Dispose() }
}
$mode = if ($checkoutRoot) { $checkoutRoot } else { 'Codex 配布版' }
Write-Output "登録しました。起動対象: $mode / ポート: $Port"
