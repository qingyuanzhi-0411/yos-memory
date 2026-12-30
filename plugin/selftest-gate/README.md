# selftest-gate —— 开场自测闸门（DSH 插件，跨平台）

会话开始时先完成 10 题自测；成绩没记下来之前，除读文件和跑自测外，其他工具都会被拒绝。
Windows / macOS / Linux 行为一致：笔记根来自环境变量、`config.json`，或插件放在 `<DSH 根>/tools/dsh-plugins/<插件>` 时由物理位置推出。

## 干什么

1. 在 `agent/created` 时判断：`source=startup` 直接拦；`source=resume` 要「上次是满分且四份文件的 hash 没变」才放行；子会话和别的工作区不管。
2. `ctx.tools.guard`：
   - `read` / `grep` / `glob` 全放行
   - `edit` / `write` 只能在笔记根和工作区内使用（答错题要先改文件）
   - `pwsh` / `bash` / `sh` 只认 `notes`、`notes.cmd`、`yos.py`、`selftest.py` 的 `selftest` 调用
   - `todo_write` / `ask_user_question` 放行，其余拒绝并写明理由
   - `selftest -Record` 前数一遍本会话 1–10 的编号答案，缺了拒绝
3. 在 `tools/result` 里检查 `_bak/selftest-state.json`：必须是 60 秒内生成、分数为 n/n，才解锁，同时写 `passes/<sessionId>.json`（记下当时四份文件的 hash）。

## 为什么

光靠系统提示里写"先自测"，模型会跳过直接干活。把流程做成工具守卫，才每次都真的走一遍。

## 配置

路径优先级：环境变量 `YOS_NOTES` / `YOS_WORKSPACE` → 插件目录 `config.json` → `YOS_ROOT` 或插件物理位置（`<DSH 根>/tools/dsh-plugins/<插件>`，经 junction 加载也会解析到真实位置）推出的根 → `~/notes`。
只设 `YOS_ROOT` 时，默认取 `<根>/notes` 与 `<根>/workspace`。
`~` 会展开成当前用户主目录；Windows 与 macOS/Linux 用各自的路径写法即可。

```json
{ "notesRoot": "~/notes", "workspace": "~/notes" }
```

Windows 也可以写成 `"C:\\notes"`，或用环境变量：

```powershell
$env:YOS_NOTES = "C:\notes"; $env:YOS_WORKSPACE = "C:\workspace"
# 或只指定安装根，笔记/工作区按标准子目录推导：
$env:YOS_ROOT = "D:\DSH"
```

```sh
export YOS_NOTES="$HOME/notes" YOS_WORKSPACE="$HOME/workspace"
```

`notesRoot` 下要有：`AGENTS.md`、`MEMORY.md`、`PERSONA.md`、`HANDOFF.md`，以及 `tools/yos.py`（或 `tools/notes`、`tools/notes.cmd`）。

## 安装

1. 把本目录放进 DSH 的插件目录（或发布成 npm 包）。
2. 脚本不存在时插件不生效（fail-open），先确认 `notesRoot/tools/yos.py` 在。
3. 重载插件，开一个新会话 → 应该看到拦截提示。

## 关掉

插件页里关掉，或删掉本 bundle；不用改 `AGENTS.md`。

## 调试

建一个空文件 `<笔记根>/_bak/selftest-gate.testmode` → 连子会话也拦，便于验收；验完删掉再重载。

日志：`<笔记根>/_bak/selftest-gate.log`（armed / skip / deny / release / error）。

## PTC（run_code）例外

PTC 会话（Programmatic Tool Calling）里，模型只能直接调 `run_code`，`read` / `pwsh` 都写在它生成的程序里。逐工具守卫看不到内层调用；硬拦会把“读笔记 + 跑自测”一起拒绝，形成死锁。

所以 `run_code` 作为传输层放行；原生工具会话（`pwsh` / `bash` / `sh`）仍按白名单拦。PTC 下闸门退化为提示，想强制 10/10 请用原生工具预设。`selftest -Record` 走 `run_code` 也能识别并写 pass。

## 边界

- 它能确认的只是「状态文件里刚写下满分」，**判不了答案本身**；定位是流程检查，跟防作弊无关。
- 答题检查只数编号，不判对错。
- `-Status` 和 `-Full` 都不写 10 题那份状态，不会被误判成已记账。
- 守卫自己抛异常时放行，避免把会话锁死。
