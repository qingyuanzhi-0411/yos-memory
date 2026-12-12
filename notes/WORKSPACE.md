# WORKSPACE —— 工作区参考

> 工作区：`<你的工作区>`　笔记根：`<你的笔记根>`
> 按需读，开场不加载。这里放**静态值**和**怎么查**，不放会变的数据。

## 〇、路由表

| 想找什么 | 去哪 |
|---|---|
| 规矩、红线、开场顺序 | `AGENTS.md` |
| 环境事实、踩过的坑 | `MEMORY.md` |
| 助手的口吻与边界 | `PERSONA.md` |
| 最近出过什么事、当时怎么定的 | `HANDOFF.md` |
| 某类任务怎么做 | `<领域>.md` |
| 目录结构、工具用法、体积规则 | 本文件 |
| 自测题与答案 | `SELFTEST.md` |

## 一、目录约定

```text
<笔记根>/
├─ AGENTS.md / MEMORY.md / PERSONA.md / HANDOFF.md / WORKSPACE.md / SELFTEST.md
├─ <领域>.md              成体系的操作手册
├─ tools/                 yos.py（核心）+ notes（macOS/Linux）/ notes.cmd（Windows）
└─ _bak/                  成绩、日志、快照（不进 git）
```

## 二、工具

> 三端同一个核心 `tools/yos.py`；命令里的 `tools/notes`，Windows 写 `tools\notes.cmd`。需要 Python 3.8+。

| 命令 | 作用 |
|---|---|
| `tools/notes find <词>` | 全库搜正文，`-Context N` 带上下文，`-Title` 只搜标题 |
| `tools/notes index [-Full]` | 文件清单 / 标题索引 |
| `tools/notes mem -Show 30` | 看最近 30 条记忆 |
| `tools/notes mem -Note "..."` | 加一条记忆；先预览，确认后加 `-Force` |
| `tools/notes check` | 体积 vs 上限、开场预算、快照、机械 lint |
| `tools/notes selftest` | 出 10 题 / 20 题，记账 |

## 三、记忆写什么

**值得写：**
- 踩过的坑，尤其是「原先以为在某个地方，后来发现不是」
- 环境类：版本、路径、编码、权限
- 某类操作的前置条件、命令、坑
- 同一件事第二次发生（最强的该记信号）

**不写：** 对话过程、情绪、别处能查到的内容、任何凭据。

**审批：** 写入前把句子贴给用户看，用户点头再落盘。
**上限：** `MEMORY.md` 6 KB；超了先删已内化的，再压缩成指针。

## 四、体积维护

- 跑 `tools/notes check`：每份文件按上限算占比，超过 80% 提示，超过 100% 报红。
- 开场要读的四份文件（`AGENTS` + `MEMORY` + `PERSONA` + `HANDOFF`）总预算 32,768 B。
- 删之前先跑 `tools/notes snapshot` 留一份当天快照。
