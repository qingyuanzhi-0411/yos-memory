<#
    memory.ps1 -- MEMORY.md 的写入与查看

    设计上刻意保持简单：
      - 不调用模型，不产生 token 费用
      - 不自动总结，内容由使用者提供
      - 不依赖第三方模块
      - 不改宿主配置，也不改系统执行策略

    默认只预览，-Force 才写。
    执行策略受限时用 .cmd 包装，或显式加 -ExecutionPolicy Bypass。

    示例：
      powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\memory.ps1 -Note "示例事实"
      powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\memory.ps1 -Note "第一行`n第二行" -Tag 环境
      powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\memory.ps1 -Show 20
#>
[CmdletBinding(DefaultParameterSetName = 'Append')]
param(
    [Parameter(ParameterSetName = 'Append', Position = 0)]
    [string]$Note,

    [Parameter(ParameterSetName = 'Append')]
    [string]$Tag = '一般',

    [Parameter(ParameterSetName = 'Append')]
    [switch]$Force,

    [Parameter(ParameterSetName = 'Show')]
    [int]$Show = 20,

    [string]$Store
)

$ErrorActionPreference = 'Stop'

if (-not $Store -or $Store -eq '') {
    $Store = Join-Path (Split-Path -Parent $PSScriptRoot) 'MEMORY.md'
}
$storeFull = [System.IO.Path]::GetFullPath($Store)

$utf8 = New-Object System.Text.UTF8Encoding($false)

if ($PSCmdlet.ParameterSetName -eq 'Show') {
    if (-not (Test-Path -LiteralPath $storeFull)) {
        Write-Output "记忆文件不存在：$storeFull"
        return
    }
    $lines   = [System.IO.File]::ReadAllLines($storeFull, [System.Text.Encoding]::UTF8)
    $entries = $lines | Where-Object { $_ -match '^- \*\*\d{4}-\d{2}-\d{2}' }
    if ($entries.Count -eq 0) { Write-Output "还没有任何条目。"; return }
    $take = [Math]::Min($Show, $entries.Count)
    Write-Output "共 $($entries.Count) 条，下面是最后 $take 条："
    Write-Output ""
    $entries | Select-Object -Last $take | ForEach-Object { Write-Output $_ }
    return
}

if ([string]::IsNullOrWhiteSpace($Note)) {
    Write-Error '没有提供内容。示例: memory.ps1 -Note "..."'
    return
}

if (-not (Test-Path -LiteralPath $storeFull)) {
    $header = @(
        '# MEMORY —— 跨会话的事实库',
        '',
        '> 这一份不参与上下文压缩，用来给新会话还原状态。',
        '> 写入：`tools\memory.cmd -Note "..."`；读取：`tools\memory.cmd -Show 30`',
        '',
        '---',
        ''
    )
    [System.IO.File]::WriteAllLines($storeFull, $header, $utf8)
    Write-Output "已生成记忆文件：$storeFull"
}

$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
# 多行文本按续行缩进，保持列表结构
$body  = (($Note.Trim() -split "`r?`n") -join "`n  ")
$entry = "- **$stamp** [$Tag] $body"

if (-not $Force) {
    Write-Output "[预览，尚未写入] 目标：$storeFull"
    Write-Output "  $entry"
    Write-Output ""
    Write-Output "确认没问题后，加 -Force 再执行一次。"
    return
}

[System.IO.File]::AppendAllText($storeFull, $entry + [Environment]::NewLine, $utf8)
Write-Output "已写入 → $storeFull"
Write-Output "  $entry"
