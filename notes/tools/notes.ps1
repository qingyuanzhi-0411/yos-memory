param([string]$Cmd)

# notes.ps1 -- 子命令分发器
# 参数统一用 $args 往下传；不要声明 ValueFromRemainingArguments，
# 经 .cmd 转发时它会把一个参数拆成多个。

$here = $PSScriptRoot
if (-not $here) { $here = Split-Path -Parent $MyInvocation.MyCommand.Path }
$rest = @($args)

switch ($Cmd) {
  'find'  { & (Join-Path $here 'find.ps1') @rest }
  'index' { & (Join-Path $here 'doc-index.ps1') @rest }
  'mem'   {
    if ($rest.Count -eq 0) { $rest = @('-Show', '30') }
    & (Join-Path $here 'memory.ps1') @rest
  }
  'check' {
    & (Join-Path $here 'check-docs.ps1') @rest
    Write-Output ''
    & (Join-Path $here 'lint.ps1') @rest
  }
  'lint' { & (Join-Path $here 'lint.ps1') @rest }
  'selftest' {
    & (Join-Path $here 'selftest.ps1') @rest
    exit $LASTEXITCODE
  }
  default {
    Write-Output '笔记库命令'
    Write-Output ''
    Write-Output '  notes.cmd find <关键词> [-Context N] [-Title]   在全部 md 里搜字面'
    Write-Output '  notes.cmd index [-Full]                        文件清单；-Full 展开标题'
    Write-Output '  notes.cmd mem [-Show N]                         列出最近 N 条记忆'
    Write-Output '  notes.cmd check                                体积体检，随后跑 lint'
    Write-Output '  notes.cmd lint                                 只跑静态检查'
    Write-Output '  notes.cmd selftest [-Full] [-Record N/10|N/20] [-Status]  出题 / 记分'
  }
}
