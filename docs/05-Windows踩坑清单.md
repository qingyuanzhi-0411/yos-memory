# 05 Windows 踩坑清单

> **本页只讲 Windows。** 三端通用的安装与命令见 [09-三端命令](09-三端命令.md)；macOS/Linux 不需要处理 BOM 与 `.cmd` 编码这些问题。


在 Windows 上写脚本、定位运行时、读会话日志，反复踩的就是下面八类坑。每条给症状、原因、能直接复制的修法。

> 环境口径：Windows PowerShell **5.1**，不是 7。`<笔记根>`、`<DSH 数据目录>`、`<工具目录>` 是占位符，按自己的布局替换。

## 一、`.ps1` 丢了 BOM

**症状**：注释里的中文成了乱码；`ParseFile` 一下子报几十条括号或标记错误，行号乱跳，可代码本身没毛病。
**原因**：没有 BOM 时 5.1 按系统 ANSI 代码页（简中 GBK）解析，一个汉字两字节，把引号和括号吃进半个字符里。
**修法**：写回带 BOM，再断言一次并跑 `ParseFile`。编辑器、补丁工具、`WriteAllText` 都会静默去 BOM，每次改完都要补。报一堆假错时先怀疑 BOM，别急着改代码。

```powershell
$p = '<笔记根>\tools\notes.ps1'
$txt = [IO.File]::ReadAllText($p, (New-Object Text.UTF8Encoding($false)))
[IO.File]::WriteAllText($p, $txt, (New-Object Text.UTF8Encoding($true)))    # 带 BOM 写回
$b = [IO.File]::ReadAllBytes($p); 'BOM: ' + (($b[0] -eq 0xEF) -and ($b[1] -eq 0xBB) -and ($b[2] -eq 0xBF))
$errs = $null; $null = [System.Management.Automation.Language.Parser]::ParseFile($p, [ref]$null, [ref]$errs)
if ($errs -and $errs.Count) { $errs | % { '{0}: {1}' -f $_.Extent.StartLineNumber, $_.Message } } else { 'parse: OK' }
```

## 二、5.1 没有的语法，加上 Restricted

**症状**：`??` 报"意外的标记 '??'"；三元报"意外的标记 '?'"；`-Encoding utf8NoBOM` 报"无法识别以下编码"；双击 `.ps1` 会被执行策略拦住。
**原因**：5.1 内置的语法和参数就到这；`utf8NoBOM` 是 PowerShell 7 才加的。执行策略出厂是 Restricted，双击 `.ps1` 会被拒绝，得用 `.cmd` 包一层或加 `-ExecutionPolicy Bypass`。动手前先看 `$PSVersionTable.PSVersion`。

| 想写 | 5.1 里换成 |
|---|---|
| `$a ?? $b` | `if ($null -ne $a) { $a } else { $b }` |
| `$c ? 'x' : 'y'` | `if ($c) { 'x' } else { 'y' }` |
| `-Encoding utf8NoBOM` | `[IO.File]::WriteAllText($p, $txt, (New-Object Text.UTF8Encoding($false)))` |

## 三、`.cmd` 里写中文

**症状**：cmd 窗口中文乱码；第一行多出乱码字符、cmd 把首行当命令名 → 提示命令不存在；`goto` 标签也匹配不上。
**原因**：`.cmd` 由 cmd 按系统传统代码页（简中 936）解析，不走 UTF-8；带 BOM 更糟，BOM 会被当成第一条命令的一部分。
**修法**：`.cmd` 只留 ASCII，中文由 `.ps1` 输出；`.ps1` 开头设 `[Console]::OutputEncoding = [Text.Encoding]::UTF8`，只管本进程。

```text
@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0check-docs.ps1" %*
```

## 四、字符串拼接

**症状**：`InvalidCastFromStringToDouble` 让整轮脚本中止；或者日志少打印半句，不报错。
**原因**：`+` 左边是数字时按加法算；行首是命令名时处于命令模式，`+` 只是普通参数，后面的东西全被塞进 `$args` 而不报错。赋值、`if` 条件、括号里则按表达式处理。

```powershell
$n = [math]::Round(285.717, 1)
$n + ' MB'          # ✗ 当加法算
'MB: ' + $n         # ✓ 字面量在前
function Say([string]$Text) { Write-Host $Text }
$v = '1.2.3'
Say '版本 ' + $v + '。'    # ✗ 只打印 "版本 "，其余进 $args
Say ('版本 ' + $v + '。')   # ✓ 整体加括号
```

## 五、读写文件必须显式编码

**症状**：中文显示成乱码、JSON 解析报错；`.ps1` 改一次，BOM 就丢了。
**原因**：`Get-Content` 在 5.1 默认按 ANSI 读；`WriteAllText($p, $txt)` 的默认编码是 UTF-8 无 BOM，正好把 BOM 抹掉。
**修法**：每次显式给编码。`.md`、`.json` 不需要 BOM，`.ps1` 必须带。

```powershell
$p = '<笔记根>\tools\notes.ps1'
$utf8 = New-Object Text.UTF8Encoding($false)   # 读：无 BOM
$bom  = New-Object Text.UTF8Encoding($true)    # 写 .ps1：带 BOM
$txt = [IO.File]::ReadAllText($p, $utf8)
[IO.File]::WriteAllText($p, $txt, $bom)
Get-Content -LiteralPath $p -Encoding UTF8     # 用 cmdlet 也别省 -Encoding
```

## 六、PATH 里没有 node、python、git

**症状**：PowerShell 把 `node` 当成未知 cmdlet；换台机器就找不到解释器；把用户目录写死后更糟。
**原因**：DSH 的 node / python 在 runtime 目录里自带一份，不进系统 PATH；便携 git 解压即用。
**修法**：先查 PATH（`Get-Command node, python, git`），再按候选目录搜，最后封成 `.cmd` 固定入口。`<DSH 数据目录>` 可能是 junction，链接断了就换真实路径；用户目录用 `$env:USERPROFILE`，别写死名字。

```powershell
$roots = @('<DSH 数据目录>\dsh-runtimes', '<DSH 程序目录>\resources\runtime', '<工具目录>\git\cmd')
foreach ($r in $roots) {
  Get-ChildItem -LiteralPath $r -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -in 'node.exe', 'python.exe', 'git.exe' } |
    Select-Object -First 3 -ExpandProperty FullName
}
```

```text
@echo off
set "NODE=<DSH 数据目录>\dsh-runtimes\<运行时>\dependencies\node\bin\node.exe"
"%NODE%" %*
```

## 七、多帧 zstd 日志只解第一帧

**症状**：解出来的 JSONL 只有第一行；或者直接抛 `Unknown frame descriptor`。
**原因**：会话日志是一行一帧拼起来的 zstd 流，每帧自包含。`zstdDecompressSync` 把整个 buffer 当一段压缩流，解完第一帧就撞上下一帧的 magic，不认。
**修法**：扫帧 magic（`28 B5 2F FD`），按偏移切片，逐帧解再拼。

```javascript
import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
const buf = readFileSync('<日志文件>');
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const starts = [];
for (let i = buf.indexOf(MAGIC); i !== -1; i = buf.indexOf(MAGIC, i + 4)) starts.push(i);
const out = [];
for (let k = 0; k < starts.length; k++) {
  const end = k + 1 < starts.length ? starts[k + 1] : buf.length;
  try { out.push(zstdDecompressSync(buf.subarray(starts[k], end))); } catch { }
}
const text = Buffer.concat(out).toString('utf8');
```

压缩数据内部也可能出现同样四字节，解失败的偏移要跳过，不能直接抛；skippable 帧（首字节 `50`–`5F`，后跟 `2A 4D 18`）同样按偏移跳过。

## 八、计划任务与链接的权限坑

**计划任务**。症状：任务显示"上次运行结果 0x1"；手动跑正常，定时跑报找不到路径或拒绝访问。原因：任务在另一账户或会话下跑，用户目录、映射盘、权限都不一样；`/TR` 里再套引号会被 cmd 吃掉。修法：命令封进 `.cmd`，`/TR` 只指那个 `.cmd`，路径写绝对路径。

```powershell
schtasks /Create /TN "notes-snapshot" /SC DAILY /ST 20:00 /TR "<笔记根>\tools\snapshot.cmd" /F
schtasks /Run /TN "notes-snapshot"
```

0x1 先查三处：路径带空格没加引号、脚本里用了相对路径、脚本自己 `exit 1`。

**目录链接**。症状：`mklink /D` 提示没有所需特权；删链接时连带删了目标；断链用 `Test-Path` 仍然返回 True。原因：目录联接（`/J`）无需提权，符号链接（`/D`、`/H`）需要管理员或开发者模式；`Remove-Item -Recurse` 会沿着链接进入目标。修法：

```powershell
cmd /c mklink /J "<链接>" "<目标>"     # 目录联接，普通权限即可
cmd /c mklink /D "<链接>" "<目标>"     # 符号链接，需管理员或开发者模式
cmd /c rmdir "<链接>"                  # 拆链接，目标不动
(Get-Item -LiteralPath "<链接>" -Force).LinkType
[IO.File]::Exists("<链接>\probe.txt")  # 判目标真的可达
```

别用 `Remove-Item -Recurse` 删链接目录。三条习惯收尾：改完 `.ps1` 跑 BOM 断言加 `ParseFile`；命令一律绝对路径加引号；数字现读，不估。
