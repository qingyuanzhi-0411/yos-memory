<#
  check-docs.ps1 —— 文档体检（轻量版）

  为什么有它：
    上下文窗口是有限的。开场文件的每一字节都在跟"能干活"抢预算，
    所以体积要像代码覆盖率一样被度量，而不是凭感觉"应该还行"。

  它做什么：
    1. 每份文档的大小 vs 上限，给状态（OK / 接近 / 超线）和动作提示
    2. 开场要读的四份文件总预算 32,768 B（字节，不是字符）
    3. 最久没改的文件（结论可能过时）
    4. 每日快照到 _bak\snapshots\<日期>\（保留 30 天，可用 -NoSnapshot 跳过）

  用法：
    tools\notes.cmd check            体积体检，随后调 lint
    tools\notes.cmd check -NoSnapshot 不写快照
#>
param([switch]$NoSnapshot, [switch]$Quiet)

$ErrorActionPreference = 'Continue'

$root = Split-Path -Parent $PSScriptRoot
if (-not $PSScriptRoot) { $root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
$bak = Join-Path $root '_bak'

# —— 上限（字节）：按"删了会丢失什么"定，不按"看着多大"定
$caps = @{
  'AGENTS.md'    = 6144
  'MEMORY.md'    = 6144
  'PERSONA.md'   = 10240
  'WORKSPACE.md' = 12288
  'HANDOFF.md'   = 20480
  'SELFTEST.md'  = 16384
}
$defaultCap = 24576
$opening = @('AGENTS.md', 'MEMORY.md', 'PERSONA.md', 'HANDOFF.md')
$openingBudget = 32768

$rows = @()
$over = 0; $near = 0
$files = @(Get-ChildItem -LiteralPath $root -Filter '*.md' -File | Sort-Object Name)
$totalB = 0

foreach ($f in $files) {
  $cap = $defaultCap
  if ($caps.ContainsKey($f.Name)) { $cap = $caps[$f.Name] }
  $len = $f.Length
  $totalB += $len
  $pct = 0
  if ($cap -gt 0) { $pct = [int][Math]::Round($len * 100.0 / $cap) }
  $state = 'OK'; $act = ''
  if ($len -gt $cap) {
    $state = '超线'; $over++
    $act = '先删：过时结论 → 压缩 → 移历史'
  } elseif ($len -gt ($cap * 0.8)) {
    $state = '接近'; $near++
    $act = '下次改动时顺手压缩'
  }
  $rows += [pscustomobject]@{ Name = $f.Name; Len = $len; Cap = $cap; Pct = $pct; State = $state; Act = $act }
}

Write-Output ("==== 体积体检 {0} ====" -f (Get-Date -Format 'yyyy-MM-dd HH:mm'))
Write-Output ''
Write-Output ('  {0,-22} {1,9} {2,9} {3,6}  {4}' -f '文件', '大小', '上限', '占比', '状态')
foreach ($r in $rows) {
  $mark = ''
  if ($r.State -ne 'OK') { $mark = '  ← ' + $r.Act }
  Write-Output ('  {0,-22} {1,8:N0} B {2,8:N0} B {3,5}%  {4}{5}' -f $r.Name, $r.Len, $r.Cap, $r.Pct, $r.State, $mark)
}

# —— 开场要读的四份文件总预算
$bootB = 0; $bootMissing = @()
foreach ($n in $opening) {
  $p = Join-Path $root $n
  if (Test-Path -LiteralPath $p) { $bootB += (Get-Item -LiteralPath $p).Length } else { $bootMissing += $n }
}
$bootPct = [int][Math]::Round($bootB * 100.0 / $openingBudget)
Write-Output ''
if ($bootMissing.Count -gt 0) {
  Write-Output ('  ⚠ 开场要读的四份文件缺：{0}' -f ($bootMissing -join ', '))
} else {
  Write-Output ('  必读四件：{0:N0} B / {1:N0} B（{2}%）' -f $bootB, $openingBudget, $bootPct)
  if ($bootB -gt $openingBudget) {
    Write-Output '  ⚠ 超总预算：在四份之间取舍——规矩留 AGENTS，事实留 MEMORY，其余压成指针。'
    $over++
  }
}

# —— 最久没改
$oldest = $files | Sort-Object LastWriteTime | Select-Object -First 1
if ($oldest) {
  $days = ((Get-Date).Date - $oldest.LastWriteTime.Date).Days
  Write-Output ('  最久没改：{0}（{1} 天前）——结论可能过时，用前先验。' -f $oldest.Name, $days)
}

Write-Output ('  合计：{0} 份 / {1:N1} KB' -f $files.Count, ($totalB / 1KB))

# 每日快照：只复制，不动源文件
if (-not $NoSnapshot) {
  $snap = Join-Path $PSScriptRoot 'snapshot.ps1'
  if (Test-Path -LiteralPath $snap) {
    $out = & powershell -NoProfile -ExecutionPolicy Bypass -File $snap 2>&1
    foreach ($l in @($out)) { Write-Output ('  ' + $l) }
  }
}

Write-Output ''
if ($over -eq 0 -and $near -eq 0) {
  Write-Output '  结论：都在限内，无需处理。'
} else {
  Write-Output ('  结论：{0} 项超线、{1} 项接近，先处理超线的。' -f $over, $near)
}
