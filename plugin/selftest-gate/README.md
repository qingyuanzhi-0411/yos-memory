# selftest-gate —— 开场自测闸门（DSH 插件）

会话开始时先完成 10 题自测；成绩没记下来之前，除读文件和跑自测外，其他工具都会被拒绝。

## 干什么

1. 在 `agent/created` 时判断：`source=startup` 直接拦；`source=resume` 要「上次是满分且四份文件的 hash 没变」才放行；子会话和别的工作区不管。
2. `ctx.tools.guard`：
   - `read` / `grep` / `glob` 全放行
   - `edit` / `write` 只能在笔记根和工作区内使用（答错题要先改文件）
   - `pwsh` 只认 `notes.cmd` / `notes.ps1` / `selftest.ps1` 的 `selftest`
   - `todo_write` / `ask_user_question` 放行，其余拒绝并写明理由
   - `selftest -Record` 前数一遍本会话 1–10 的编号答案，缺了拒绝
3. 在 `tools/result` 里检查 `_bak\selftest-state.json`：必须是 60 秒内生成、分数为 n/n，才解锁，同时写 `passes\<sessionId>.json`（记下当时四份文件的 hash）。

## 为什么

光靠系统提示里写"先自测"，模型会跳过直接干活。把流程做成工具守卫，才每次都真的走一遍。

## 配置

路径优先级：环境变量 `YOS_NOTES` / `YOS_WORKSPACE` → 插件目录 `config.json` → 默认值。

```json
{ "notesRoot": "C:\\notes", "workspace": "C:\\workspace" }
```

`notesRoot` 下要有：`AGENTS.md`、`MEMORY.md`、`PERSONA.md`、`HANDOFF.md`、`tools\selftest.ps1`。

## 安装

1. 把本目录放到 DSH 的插件目录（或发布成 npm 包）。
2. 脚本不存在时插件不生效（fail-open），先确认 `notesRoot\tools\selftest.ps1` 在。
3. 重载插件，开一个新会话 → 应该看到拦截提示。

## 关掉

插件页里关掉，或删掉本 bundle；不用改 `AGENTS.md`。

## 调试

建一个空文件 `<笔记根>\_bak\selftest-gate.testmode` → 连子会话也拦，便于验收；验完删掉再重载。

日志：`<笔记根>\_bak\selftest-gate.log`（armed / skip / deny / release / error）。

## 边界

- 它只能确认「状态文件刚刚写了满分」，**验不了答案本身对不对**；这是流程闸，不是防作弊。
- 答题检查只数编号，不判对错。
- `-Status` 和 `-Full` 都不写 10 题那份状态，不会被误判成已记账。
- 守卫自己抛异常时放行，避免把会话锁死。
