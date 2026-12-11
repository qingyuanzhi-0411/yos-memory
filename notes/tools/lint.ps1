param([int]$Max = 40)

# lint.ps1 -- 静态检查，只覆盖机器能判的三类：
#   1. 相对链接指向的 .md 是否存在
#   2. 正文引用到的 tools 脚本是否真的存在
#   3. 有没有写未来的日期
# 前后矛盾、结论过时这类语义问题，脚本查不出来。
# 只读，不改文件。

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
if (-not $PSScriptRoot) { $root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
$issues = New-Object System.Collections.Generic.List[string]

foreach ($f in @(Get-ChildItem -LiteralPath $root -Filter '*.md' -File | Sort-Object Name)) {
  $lines = @(Get-Content -LiteralPath $f.FullName -Encoding UTF8)
  for ($ln = 1; $ln -le $lines.Count; $ln++) {
    $l = $lines[$ln - 1]

    # 绝对路径不查：旧路径、带通配的、外接盘没插的，误报太多

    foreach ($m in [regex]::Matches($l, '\]\(([^)\s]+\.md[^)\s]*)\)')) {
      $t = $m.Groups[1].Value
      if ($t -match '^(https?:|mailto:)') { continue }
      $t = ($t -split '#')[0]
      if (-not $t) { continue }
      $full = Join-Path $root $t
      if (-not (Test-Path -LiteralPath $full)) {
        $issues.Add(("{0}:{1}  链到的文件不存在：{2}" -f $f.Name, $ln, $t))
      }
    }

    foreach ($m in [regex]::Matches($l, 'tools\\[A-Za-z0-9_\-\.]+\.(ps1|cmd)')) {
      $rel = $m.Value
      if (-not (Test-Path -LiteralPath (Join-Path $root $rel))) {
        $issues.Add(("{0}:{1}  引用的脚本不存在：{2}" -f $f.Name, $ln, $rel))
      }
    }

    foreach ($m in [regex]::Matches($l, '\b(20\d{2})-(\d{2})-(\d{2})\b')) {
      try {
        $d = [datetime]::ParseExact($m.Value, 'yyyy-MM-dd', $null)
        if ($d -gt (Get-Date).Date) {
          $issues.Add(("{0}:{1}  日期在将来：{2}" -f $f.Name, $ln, $m.Value))
        }
      } catch { }
    }
  }
}

Write-Output "==== 静态检查（$(Get-Date -Format 'yyyy-MM-dd HH:mm')）===="
if ($issues.Count -eq 0) {
  Write-Output "  ✓ 没有发现断链、缺脚本或未来日期"
} else {
  Write-Output ("  ⚠ {0} 处有问题：" -f $issues.Count)
  $n = 0
  foreach ($i in $issues) {
    if ($n -ge $Max) { Write-Output ("      …还有 {0} 处未列出（用 -Max N 调大）" -f ($issues.Count - $Max)); break }
    Write-Output ("      " + $i)
    $n++
  }
}
$issues.Count
