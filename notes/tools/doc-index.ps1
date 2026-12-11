<#
  doc-index.ps1 -- 列出笔记根下的 md；加 -Full 时展开二级标题

  默认模式一个文件一行：字节数、H2 数量、用途标签。
  -Full 模式在文件下列出二级标题和行号，代码块里的 # 不会被当成标题。

  用法：
    notes.cmd index
    notes.cmd index -Full
#>
param([switch]$Full)

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
if (-not $PSScriptRoot) { $root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }

$files = @(Get-ChildItem -LiteralPath $root -Filter '*.md' -File | Sort-Object Name)
$totalB = 0

function Get-Tag([string]$name) {
  if ($name -eq 'AGENTS.md') { return '[每会话加载]' }
  if ($name -eq 'MEMORY.md' -or $name -eq 'PERSONA.md' -or $name -eq 'HANDOFF.md') { return '[开场读]' }
  if ($name -eq 'SELFTEST.md') { return '[题库]' }
  if ($name -like '*归档*') { return '[旧档]' }
  if ($name -like '*-人读.md') { return '[人物]' }
  return ''
}

function Get-H2([string]$path) {
  $out = New-Object System.Collections.Generic.List[object]
  $inCode = $false
  $ln = 0
  foreach ($l in (Get-Content -LiteralPath $path -Encoding UTF8)) {
    $ln++
    if ($l -match '^\s*```') { $inCode = -not $inCode; continue }
    if ($inCode) { continue }
    if ($l -match '^##\s+(.+)$') {
      $out.Add([pscustomobject]@{ Line = $ln; Text = $Matches[1].Trim() })
    }
  }
  return $out
}

if ($Full) {
  Write-Output ("==== 标题索引（{0} 个文件）====" -f $files.Count)
  Write-Output ''
} else {
  $sum = 0
  foreach ($f in $files) { $sum += $f.Length }
  Write-Output ("==== 文件清单（{0} 个 / {1:N1} KB）====" -f $files.Count, ($sum / 1KB))
  Write-Output ''
}

foreach ($f in $files) {
  $totalB += $f.Length
  $tag = Get-Tag $f.Name
  $h2 = @(Get-H2 $f.FullName)
  if ($Full) {
    Write-Output ('--- {0}  {1:N1} KB  H2×{2}  {3}' -f $f.Name, ($f.Length / 1KB), $h2.Count, $tag)
    foreach ($h in $h2) {
      Write-Output ('  {0,4}  {1}' -f $h.Line, $h.Text)
    }
    Write-Output ''
  } else {
    $line = ('{0,-34} {1,6:N1} KB  H2×{2,2}  {3}' -f $f.Name, ($f.Length / 1KB), $h2.Count, $tag)
    Write-Output $line.TrimEnd()
  }
}

Write-Output ''
if ($Full) {
  Write-Output ("合计 {0} 个 / {1:N1} KB；行号可以直接给 read 的 offset 用。" -f $files.Count, ($totalB / 1KB))
} else {
  Write-Output ("合计 {0} 个 / {1:N1} KB。想看某一节：notes.cmd index -Full；想搜字面：notes.cmd find" -f $files.Count, ($totalB / 1KB))
}
