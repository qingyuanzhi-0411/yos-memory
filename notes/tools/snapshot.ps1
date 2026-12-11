<#
  snapshot.ps1 -- 把笔记根整份复制到 _bak\snapshots\<日期>\

  轮换版本只覆盖接近上限的文件；其余文件改坏了没得回退，所以每天整份留一版。

  规则：
    - 目标是 _bak\snapshots\YYYY-MM-DD\，放入根目录 md 和 tools 下的脚本
    - 当天已经有就跳过，-Force 强制重做
    - 最久保留 30 天；只清日期命名的目录
    - 只复制，不动源文件

  用法：
    tools\snapshot.cmd
    tools\snapshot.cmd -Force
#>
param([switch]$Force)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
if (-not $PSScriptRoot) { $root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
$snapRoot = Join-Path $root '_bak\snapshots'
$today = Get-Date -Format 'yyyy-MM-dd'
$dst = Join-Path $snapRoot $today

# 第一步：清掉超过 30 天的日期目录
$limit = (Get-Date).Date.AddDays(-30)
$pruned = 0
if (Test-Path -LiteralPath $snapRoot) {
  foreach ($d in @(Get-ChildItem -LiteralPath $snapRoot -Directory -ErrorAction SilentlyContinue)) {
    if ($d.Name -notmatch '^\d{4}-\d{2}-\d{2}$') { continue }
    $dt = [datetime]::ParseExact($d.Name, 'yyyy-MM-dd', $null)
    if ($dt -lt $limit) {
      Remove-Item -LiteralPath $d.FullName -Recurse -Force
      $pruned++
    }
  }
}

# 第二步：当天已有就退出
if ((Test-Path -LiteralPath $dst) -and (-not $Force)) {
  $n = @(Get-ChildItem -LiteralPath $dst -Recurse -File -ErrorAction SilentlyContinue).Count
  Write-Output ("今日快照已存在（{0} 个文件），跳过" -f $n)
  if ($pruned -gt 0) { Write-Output ("清理：移除 {0} 份过期快照" -f $pruned) }
  return
}

# 第三步：复制
New-Item -ItemType Directory -Path $dst -Force | Out-Null
foreach ($f in @(Get-ChildItem -LiteralPath $root -Filter '*.md' -File)) {
  Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $dst $f.Name) -Force
}
$toolSrc = Join-Path $root 'tools'
if (Test-Path -LiteralPath $toolSrc) {
  $toolDst = Join-Path $dst 'tools'
  New-Item -ItemType Directory -Path $toolDst -Force | Out-Null
  foreach ($f in @(Get-ChildItem -LiteralPath $toolSrc -File | Where-Object { $_.Extension -in '.ps1', '.cmd' })) {
    Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $toolDst $f.Name) -Force
  }
}

$all = @(Get-ChildItem -LiteralPath $dst -Recurse -File)
$bytes = ($all | Measure-Object -Property Length -Sum).Sum
Write-Output ("写入 {0} 个文件（{1:N0} B）到 _bak\snapshots\{2}" -f $all.Count, $bytes, $today)
if ($pruned -gt 0) { Write-Output ("清理：移除 {0} 份过期快照" -f $pruned) }
