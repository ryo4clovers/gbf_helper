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
foreach ($file in 'host.cmd','host.ps1') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $directory -Force
}
$config = @{ checkout = $checkoutRoot; codexExe = $CodexExe; codexHome = $codexHomePath; port = $Port }
[IO.File]::WriteAllText((Join-Path $directory 'config.json'), ($config | ConvertTo-Json), $utf8)
$name = 'jp.gbfhelper.calculator'
$manifest = @{ name = $name; description = 'GBF Helper calculator'; type = 'stdio'
    path = (Join-Path $directory 'host.cmd'); allowed_origins = @("chrome-extension://$ExtensionId/") }
$manifestPath = Join-Path $directory 'manifest.json'
[IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json), $utf8)
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Software\Google\Chrome\NativeMessagingHosts\$name")
try { $key.SetValue('', $manifestPath) } finally { $key.Dispose() }
$mode = if ($checkoutRoot) { $checkoutRoot } else { 'Codex 配布版' }
Write-Output "登録しました。起動対象: $mode / ポート: $Port"
