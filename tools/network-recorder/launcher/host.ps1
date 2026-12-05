# Chrome sends one length-prefixed UTF-8 message per sendNativeMessage call.
$ErrorActionPreference = 'Stop'

function Read-OpenRequest {
    $reader = New-Object IO.BinaryReader([Console]::OpenStandardInput())
    $size = $reader.ReadUInt32()
    if ($size -lt 1 -or $size -gt 256) { throw '不正な要求サイズです。' }
    $bytes = $reader.ReadBytes($size)
    if ($bytes.Length -ne $size) { throw '要求を読み取れませんでした。' }
    $request = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    if ($request.action -cne 'open') { throw '未対応の操作です。' }
}

function Get-PlayerRoot($config) {
    $env:CODEX_HOME = $config.codexHome
    $cli = $config.codexExe
    if (!$cli) {
        $cli = (Get-Command codex.cmd,codex.exe -CommandType Application -ErrorAction SilentlyContinue |
            Select-Object -First 1).Source
    }
    if (!$cli) { throw 'Codex CLI が見つかりません。登録時に -CodexExe を指定してください。' }
    $output = & $cli plugin list -m gbf-helper-players --json
    if ($LASTEXITCODE) { throw 'Codex のプラグイン一覧を取得できませんでした。' }
    $plugins = @(($output -join "`n" | ConvertFrom-Json).installed | Where-Object {
        $_.pluginId -eq 'gbf-helper@gbf-helper-players' -and $_.enabled -and $_.installed
    })
    if ($plugins.Count -ne 1 -or $plugins[0].version -notmatch '^[0-9A-Za-z][0-9A-Za-z.+_-]*$') {
        throw 'Codex で配布版 gbf-helper@gbf-helper-players をインストールして有効にしてください。'
    }
    return Join-Path $config.codexHome "plugins/cache/gbf-helper-players/gbf-helper/$($plugins[0].version)"
}

function Get-Listener($port) {
    Get-CimInstance -Namespace root/StandardCimv2 -ClassName MSFT_NetTCPConnection -Filter "LocalPort=$port AND State=2" |
        Where-Object { $_.LocalAddress -in '127.0.0.1','0.0.0.0','::' } | Select-Object -First 1
}

function Open-Calculator($config) {
    $root = if ($config.checkout) { $config.checkout } else { Get-PlayerRoot $config }
    $entry = Join-Path $root 'mcp-server\dist\webServer.js'
    $node = Join-Path $root 'runtime\node.exe'
    if ($config.checkout -and !(Test-Path -LiteralPath $node)) { $node = (Get-Command node.exe).Source }
    if (!(Test-Path -LiteralPath $node -PathType Leaf) -or !(Test-Path -LiteralPath $entry -PathType Leaf)) {
        throw "計算機の実行ファイルがありません。インストールまたはビルドを確認してください。 $root"
    }
    $port = [int]$config.port
    $listener = Get-Listener $port
    if ($listener) {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
        if ($process.ExecutablePath -ne $node -or $process.CommandLine -notmatch ('(?:^|[ "])' + [regex]::Escape($entry) + '(?:"|$)')) {
            throw "ポート $port は別のプロセスが使用中です。終了するか、-Port で別のポートを登録してください。"
        }
    } else {
        # Start independently of Chrome's native-host lifetime with a hidden window.
        $environment = @("GBF_CALCULATOR_PORT=$port")
        foreach ($key in 'SystemRoot','TEMP','TMP','LOCALAPPDATA','USERPROFILE','GBF_IMAGE_DIR','GBF_KNOWLEDGE_PATH') {
            $value = [Environment]::GetEnvironmentVariable($key)
            if ($value) { $environment += "$key=$value" }
        }
        $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{
            ShowWindow = [uint16]0; EnvironmentVariables = [string[]]$environment
        }
        $created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
            CommandLine = ('"{0}" "{1}"' -f $node,$entry); CurrentDirectory = $root; ProcessStartupInformation = $startup
        }
        if ($created.ReturnValue -ne 0) { throw "計算機を起動できませんでした (Windows $($created.ReturnValue))。" }
        $until = [DateTime]::UtcNow.AddSeconds(12)
        do {
            Start-Sleep -Milliseconds 200
            $listener = Get-Listener $port
            if (!$listener -and !(Get-Process -Id $created.ProcessId -ErrorAction SilentlyContinue)) { break }
        } until ($listener -or [DateTime]::UtcNow -ge $until)
        if (!$listener -or $listener.OwningProcess -ne $created.ProcessId) { throw "計算機がポート $port で起動しませんでした。" }
    }
    $page = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$port/" -TimeoutSec 5 -MaximumRedirection 0
    if ($page.StatusCode -ne 200) { throw '計算画面を読み込めませんでした。' }
    return @{ ok = $true; port = $port }
}

try {
    Read-OpenRequest
    $config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'config.json') -Encoding UTF8 -Raw | ConvertFrom-Json
    $mutex = New-Object Threading.Mutex($false, "Local\GBFHelper.Calculator.$($config.port)")
    try {
        try { $locked = $mutex.WaitOne(20000) } catch [Threading.AbandonedMutexException] { $locked = $true }
        if (!$locked) { throw '起動処理が進行中です。少し待ってから再試行してください。' }
        $result = Open-Calculator $config
    } finally {
        if ($locked) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
} catch {
    $result = @{ ok = $false; error = $_.Exception.Message }
}
$body = [Text.Encoding]::UTF8.GetBytes(($result | ConvertTo-Json -Compress))
$writer = New-Object IO.BinaryWriter([Console]::OpenStandardOutput())
$writer.Write([uint32]$body.Length)
$writer.Write($body)
$writer.Flush()
