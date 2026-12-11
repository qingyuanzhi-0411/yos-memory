<#
  selftest.ps1 -- 出题、记账、算四份文件的指纹

  它做三件事：
    1. 出题：从 SELFTEST.md 的「## 九、自测」或「## 十、20 题回归」里取编号行
    2. 记账：成绩写进 _bak\selftest-state.json，日志追加到 _bak\selftest.log
    3. 指纹：开场要读的四份文件的字节拼起来算 SHA256，用来判断有没有被改

  用法：
    notes.cmd selftest
    notes.cmd selftest -Record '10/10'
    notes.cmd selftest -Status
    notes.cmd selftest -Full
    notes.cmd selftest -Full -Record '18/20'
#>
param(
  [string]$Record = '',
  [string]$Note = '',
  [switch]$Status,
  [switch]$Full
)

$ErrorActionPreference = 'Stop'

$root      = Split-Path -Parent $PSScriptRoot
if (-not $PSScriptRoot) { $root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
$doc       = Join-Path $root 'SELFTEST.md'
$bak       = Join-Path $root '_bak'
$utf8      = New-Object System.Text.UTF8Encoding($false)
$now       = Get-Date -Format 'yyyy-MM-dd HH:mm'

$mode      = '10'
$statePath = Join-Path $bak 'selftest-state.json'
$logPath   = Join-Path $bak 'selftest.log'
$section   = '九、自测'
$secLabel  = '九'
$expect    = 10
$title     = '自测（10 题）'
$recordLabel = '自测'
$denom     = '10'
if ($Full) {
  $mode      = '20'
  $statePath = Join-Path $bak 'selftest-full-state.json'
  $logPath   = Join-Path $bak 'selftest-full.log'
  $section   = '十、20 题回归'
  $secLabel  = '十'
  $expect    = 20
  $title     = '回归（20 题）'
  $recordLabel = '回归'
  $denom     = '20'
}

function Get-OpeningHash {
  $files = @()
  foreach ($n in @('AGENTS.md', 'MEMORY.md', 'PERSONA.md', 'HANDOFF.md')) { $files += (Join-Path $root $n) }

  $ms = New-Object System.IO.MemoryStream
  foreach ($f in $files) {
    if (-not (Test-Path -LiteralPath $f)) { return 'missing' }
    $b = [System.IO.File]::ReadAllBytes($f)
    if ($f -like '*HANDOFF.md') {
      # 状态行每天会变，先剔掉再算指纹
      $txt = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8)
      $txt = (($txt -split '\r?\n') | Where-Object { $_ -notmatch '^- \*\*(审计|核验|工具|回归)\*\*：' }) -join "`n"
      $b = (New-Object System.Text.UTF8Encoding($false)).GetBytes($txt)
    }
    $ms.Write($b, 0, $b.Length)
  }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $h = $sha.ComputeHash($ms.ToArray())
  $sha.Dispose(); $ms.Dispose()
  return ([System.BitConverter]::ToString($h) -replace '-', '').Substring(0, 12).ToLower()
}

function Get-State([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  try {
    return ([System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8) | ConvertFrom-Json)
  } catch { return $null }
}

$curHash = Get-OpeningHash
$state = Get-State $statePath

if ($Status -and $Record -ne '') {
  Write-Output '查询和记账不能同时指定：-Status 只读状态。'
  exit 1
}

$lastTxt = '尚无记录（第一次跑）'
$changeTxt = '无基线'
if ($state) {
  $lastTxt = ('{0} ｜ {1}' -f [string]$state.time, [string]$state.score)
  if ([string]$state.hash -eq $curHash) {
    $changeTxt = '四份文件自上次记账后没有变动'
  } else {
    $changeTxt = ('四份文件有变动：{0} → {1}' -f [string]$state.hash, $curHash)
  }
}

if ($Status) {
  Write-Output ('{0} ｜ 上次成绩：{1} ｜ {2}' -f $title, $lastTxt, $changeTxt)
  if (Test-Path -LiteralPath $logPath) {
    Write-Output ('日志文件：{0}（最后 3 行）' -f $logPath)
    Get-Content -LiteralPath $logPath -Encoding UTF8 | Select-Object -Last 3 | ForEach-Object { Write-Output ('  ' + $_) }
  }
  return
}

if ($Record -ne '') {
  $ok = ($Record -match ('^(\d{1,2})/' + $denom + '$'))
  if ($ok) { $num = [int]$Matches[1]; if ($num -gt [int]$denom) { $ok = $false } }
  if (-not $ok) {
    Write-Output ('成绩写法不对：{0}（应为 0/{1} 到 {1}/{1}）' -f $Record, $denom)
    exit 1
  }
  $noteTxt = $Note.Trim()
  $line = ('{0} | {1} | hash {2} | {3}' -f $now, $Record, $curHash, $noteTxt)
  if (-not (Test-Path -LiteralPath $bak)) { New-Item -ItemType Directory -Path $bak -Force | Out-Null }
  [System.IO.File]::AppendAllText($logPath, $line + [Environment]::NewLine, $utf8)
  $obj = [pscustomobject]@{ time = $now; score = $Record; hash = $curHash; note = $noteTxt; mode = $mode }
  [System.IO.File]::WriteAllText($statePath, ($obj | ConvertTo-Json), $utf8)
  Write-Output ((('已记账（{0}）：' -f $recordLabel)) + $line)
  return
}

# 出题：只输出题干
if (-not (Test-Path -LiteralPath $doc)) {
  Write-Output ('题面文件不存在：' + $doc)
  exit 1
}
$lines = [System.IO.File]::ReadAllLines($doc, [System.Text.Encoding]::UTF8)

$start = -1; $ans = -1
$startRe = '^##\s*' + [regex]::Escape($section)
for ($i = 0; $i -lt $lines.Count; $i++) {
  if ($start -lt 0 -and $lines[$i] -match $startRe) { $start = $i }
  elseif ($start -ge 0 -and $lines[$i] -match '^\s*答案\s*[：:]') { $ans = $i; break }
}
if ($start -lt 0 -or $ans -lt 0) {
  Write-Output ('在 {0} 里没找到「## {1}」或「答案：」这一行。' -f $doc, $secLabel)
  exit 1
}

$qs = @()
for ($i = $start + 1; $i -lt $ans; $i++) {
  if ($lines[$i] -match '^\s*\d{1,2}\.\s+\S') { $qs += $lines[$i].Trim() }
}
if ($qs.Count -ne $expect) {
  Write-Output ('题目数量不符：找到 {0} 道，应为 {1} 道（检查 {2} 的 §{3}）' -f $qs.Count, $expect, $doc, $secLabel)
  exit 1
}

Write-Output ('==== {0} {1} ====' -f $title, $now)
Write-Output ('上次成绩：{0} ｜ {1}' -f $lastTxt, $changeTxt)
Write-Output ('别急着看 SELFTEST.md 第{0}节的答案，先答完。' -f $secLabel)
if (-not $Full) {
  Write-Output '怎么判：第 2、6、8、10 题只要能说出该查哪份文件就算对，那四份本来不含领域细节。'
} else {
  Write-Output '本次结构：检索 12 道、更新 4 道（13–16 为时序）、拒答 4 道。'
}
Write-Output ''
foreach ($q in $qs) { Write-Output $q }
Write-Output ''
if (-not $Full) {
  Write-Output '答完后对照 SELFTEST.md 第 9 节末尾的答案，逐条核。'
  Write-Output '全对就执行：notes.cmd selftest -Record 10/10'
  Write-Output '答错就改文件，然后执行：notes.cmd selftest -Record 9/10 -Note "第 X 题：..."'
  Write-Output '（完整回归：notes.cmd selftest -Full）'
} else {
  Write-Output '答完后对照 SELFTEST.md 第 10 节末尾的答案，逐条核。'
  Write-Output '基线：notes.cmd selftest -Full -Record 20/20'
  Write-Output '有错：改完文件后 -Full -Record 18/20 -Note "第 X 题：..."'
}
