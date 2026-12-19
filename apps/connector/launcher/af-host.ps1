$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'player-root.ps1')
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'config.json') -Encoding UTF8 -Raw | ConvertFrom-Json
$root = if ($config.checkout) { $config.checkout } else { Get-PlayerRoot $config }
$node = Join-Path $root 'runtime\node.exe'
$entry = Join-Path $root 'packages\artifacts\af-native.mjs'
if (!(Test-Path -LiteralPath $entry -PathType Leaf)) { throw 'Update GBFHelper to a version supporting the AF database.' }

# Forward bytes, not PowerShell pipeline text (Chrome messages contain binary lengths).
$info = New-Object Diagnostics.ProcessStartInfo
$info.FileName = $node
$info.Arguments = '"' + $entry + '"'
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$info.RedirectStandardInput = $true
$info.RedirectStandardOutput = $true
$worker = [Diagnostics.Process]::Start($info)
try {
    $requests = New-Object IO.BinaryReader([Console]::OpenStandardInput())
    $replies = New-Object IO.BinaryReader($worker.StandardOutput.BaseStream)
    $toNode = New-Object IO.BinaryWriter($worker.StandardInput.BaseStream)
    $toChrome = New-Object IO.BinaryWriter([Console]::OpenStandardOutput())
    while ($true) {
        try { $size = $requests.ReadUInt32() } catch [IO.EndOfStreamException] { break }
        if ($size -lt 1 -or $size -gt 8MB) { throw 'Invalid AF request size' }
        $body = $requests.ReadBytes($size)
        if ($body.Length -ne $size) { throw 'Incomplete AF request' }
        $toNode.Write($size)
        $toNode.Write($body)
        $toNode.Flush()
        $replySize = $replies.ReadUInt32()
        if ($replySize -lt 1 -or $replySize -gt 1MB) { throw 'Invalid AF response size' }
        $reply = $replies.ReadBytes($replySize)
        if ($reply.Length -ne $replySize) { throw 'Incomplete AF response' }
        $toChrome.Write($replySize)
        $toChrome.Write($reply)
        $toChrome.Flush()
    }
    $worker.StandardInput.Close()
    $worker.WaitForExit()
    exit $worker.ExitCode
} finally {
    $worker.Dispose()
}
