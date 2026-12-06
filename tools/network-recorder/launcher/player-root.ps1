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
