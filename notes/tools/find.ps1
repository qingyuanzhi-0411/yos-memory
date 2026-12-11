param(
  [Parameter(Mandatory = $true, Position = 0)][string]$Pattern,
  [int]$Context = 0,
  [switch]$Title,
  [int]$Max = 80
)

# find.ps1 -- 在笔记根的 md 里按字面搜
#   find.cmd 关键词              只列出命中的行
#   find.cmd 关键词 -Context 2   每处带前后两行
#   find.cmd 关键词 -Title       只在标题里搜
# 只读，不写文件。

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $PSScriptRoot) { $root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
$files = @(Get-ChildItem -LiteralPath $root -Filter '*.md' -File | Sort-Object Name)
$total = 0
$truncated = $false

foreach ($f in $files) {
  $lines = @(Get-Content -LiteralPath $f.FullName -Encoding UTF8)
  $hits = New-Object System.Collections.Generic.List[int]
  $inCode = $false
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $l = $lines[$i]
    if ($l -match '^\s*```') { $inCode = -not $inCode; continue }
    if ($Title -and $inCode) { continue }
    if ($Title -and ($l -notmatch '^#')) { continue }
    if ($l.IndexOf($Pattern, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { $hits.Add($i) }
  }
  if ($hits.Count -eq 0) { continue }

  Write-Output ('=== ' + $f.Name + '   命中 ' + $hits.Count + ' 处 ===')
  foreach ($i in $hits) {
    $total++
    if ($total -gt $Max) { $truncated = $true; break }
    $from = [Math]::Max(0, $i - $Context)
    $to = [Math]::Min($lines.Count - 1, $i + $Context)
    for ($k = $from; $k -le $to; $k++) {
      $mark = if ($k -eq $i) { '>' } else { ' ' }
      $txt = $lines[$k]
      if ($txt.Length -gt 160) { $txt = $txt.Substring(0, 160) + '…' }
      Write-Output ('  {0}{1,4}: {2}' -f $mark, ($k + 1), $txt)
    }
    if ($Context -gt 0 -and $i -lt $to) { Write-Output '        ---' }
  }
  Write-Output ''
}

if ($total -eq 0) {
  Write-Output ('没有命中：' + $Pattern)
} elseif ($truncated) {
  Write-Output ('（命中超过 ' + $Max + ' 条，已截断；-Max N 可放宽）')
}
