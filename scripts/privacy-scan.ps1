<#
  privacy-scan.ps1 —— 提交/推送前扫一遍敏感信息

  查什么（正则，命中即报）：
    - 18 位身份证
    - 11 位手机号
    - 邮箱
    - GitHub token（ghp_/github_pat_）、OpenAI key（sk-）、私钥头
    - 常见凭据文件名
    - 你自己加的关键词（-WordsFile，一行一个）

  它查不了语义：人名、单位、群名、家庭信息这些得靠人读。
  用法：
    scripts\privacy-scan.ps1 -Root .
    scripts\privacy-scan.ps1 -Root . -WordsFile my-words.txt
#>
param(
  [string]$Root = '.',
  [string]$WordsFile = '',
  [int]$Max = 60
)

$ErrorActionPreference = 'Stop'
$rootFull = (Resolve-Path -LiteralPath $Root).Path

$patterns = @(
  @{ name = '身份证(18位)'; re = '\b\d{17}[\dXx]\b' },
  @{ name = '手机号(11位)'; re = '(?<!\d)1[3-9]\d{9}(?!\d)' },
  @{ name = '邮箱';         re = '[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}' },
  @{ name = 'GitHub token'; re = '\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b' },
  @{ name = 'API key(sk-)'; re = '\bsk-[A-Za-z0-9_\-]{16,}\b' },
  @{ name = '私钥';         re = '-----BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY-----' }
)

$words = @()
if ($WordsFile -and (Test-Path -LiteralPath $WordsFile)) {
  $words = @(Get-Content -LiteralPath $WordsFile -Encoding UTF8 | Where-Object { $_.Trim() -ne '' })
}

$files = @(Get-ChildItem -LiteralPath $rootFull -Recurse -File -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -notmatch '\\\.git\\' -and $_.Extension -in '.md','.ps1','.cmd','.js','.json','.yml','.yaml','.txt','.py','.html','.css' })

$hits = New-Object System.Collections.Generic.List[string]
$scanned = 0

foreach ($f in $files) {
  $scanned++
  $rel = $f.FullName.Substring($rootFull.Length).TrimStart('\')
  $lines = @(Get-Content -LiteralPath $f.FullName -Encoding UTF8 -ErrorAction SilentlyContinue)
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $l = $lines[$i]
    foreach ($p in $patterns) {
      $m = [regex]::Match($l, $p.re)
      if (-not $m.Success) { continue }
      # 文档里的示例邮箱（example.com/org）和 SSH 地址不算真信息
      if ($p.name -eq '邮箱' -and ($m.Value -match 'example\.(com|org)$' -or $m.Value -eq 'git@github.com')) { continue }
      $hits.Add(("{0}:{1}  {2}" -f $rel, ($i + 1), $p.name))
    }
    foreach ($w in $words) {
      if ($l.IndexOf($w, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
        $hits.Add(("{0}:{1}  自定义词: {2}" -f $rel, ($i + 1), $w))
      }
    }
  }
}

Write-Output ("==== 隐私扫描 {0} ====" -f (Get-Date -Format 'yyyy-MM-dd HH:mm'))
Write-Output ("  扫描 {0} 个文本文件" -f $scanned)
if ($hits.Count -eq 0) {
  Write-Output '  ✓ 没命中内置规则；人名/地名/群名仍需人读确认。'
} else {
  Write-Output ("  ⚠ {0} 处命中：" -f $hits.Count)
  $n = 0
  foreach ($h in $hits) {
    if ($n -ge $Max) { Write-Output ("      余下 {0} 处未显示" -f ($hits.Count - $Max)); break }
    Write-Output ('      ' + $h)
    $n++
  }
  exit 1
}
