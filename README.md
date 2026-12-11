# YOS —— 给 AI 助手一套跨会话记忆

> **Yesterday-OS——让AI，记住你的昨天。**
>
> YOS = Yesterday-OS，一套纯文本的跨会话记忆模板：让 AI 在会话被压缩、重启、换窗口之后，仍然记得「规矩」和「事实」，而不是每次开场都重新认识你。
> 全部是纯文本 + PowerShell，不调模型、不装依赖、不花 token。

[四层模型](#四层模型) · [快速开始](#快速开始windows) · [开场自测](#开场自测10-题) · [闸门插件](#闸门插件可选) · [文档](#文档索引) · [隐私](#隐私)

---

## 解决什么问题

长对话会被压缩，新会话没有昨天。常见的两种做法都不太行：

- **全塞进系统提示**：上下文预算被吃光，真正干活的地方不够；而且越写越乱。
- **让 AI 自己"记住"**：它记不住，只会自信地编。

这套做法是把记忆**外置成文件**，并且给每份文件划死职责和字节上限。AI 开场读四份，干活时按路由查，收尾把新事实写回去。

三个可量化的点：

| 机制 | 作用 |
|---|---|
| 四层分离 | 规矩 / 事实 / 历史 / 人设各占一份，互不污染 |
| 开场自测 10 题 | 每会话先证明"读懂了"，9/10 不算过 |
| 字节上限 + 体检 | 开场要读的四份文件总预算 32,768 B，超了就删，不靠感觉 |

## 四层模型

| 文件 | 角色 | 写什么 | 不写什么 | 上限 |
|---|---|---|---|---|
| `AGENTS.md` | 规矩 | 红线、流程、"不知道就会做错"的 | 细节、数据、故事 | 6 KB |
| `MEMORY.md` | 事实 | 环境坑、版本、路径、教训 | 事件史、情绪、凭据 | 6 KB |
| `HANDOFF.md` | 历史 | 某天为什么这么定、错误假设→真因 | 逐字对话 | 20 KB |
| `PERSONA.md` | 人设 | 称呼、口吻、边界 | 技术细节 | 10 KB |
| `WORKSPACE.md` | 参考 | 目录、工具用法、路由表 | 会变的值 | 12 KB |

四条原则：

1. **只写「少了它就会出错」的内容。** 每个字节都在挤占干活的空间。
2. **会变的不写值，写怎么查。** 版本号、条数、体积一律现读。
3. **事件史不进事实层。** 事实层只更新、不追加；历史层只追加、每条两行内。
4. **写完就跑体检。** 体积、链接、工具引用都要机器验一遍。

## 仓库结构

```text
yos-memory/
├─ notes/                 可直接拷走的笔记库模板
│  ├─ AGENTS.md           规矩（宿主每会话自动加载）
│  ├─ MEMORY.md           事实与教训
│  ├─ PERSONA.md          人设与口吻
│  ├─ HANDOFF.md          交接笔记（事实层 / 时间层）
│  ├─ WORKSPACE.md        目录、工具、路由表
│  ├─ SELFTEST.md         10 题 + 20 题题库（含答案）
│  └─ tools/
│     ├─ notes.ps1        命令分发：find / index / mem / check / lint / selftest
│     ├─ memory.ps1       记忆追加与查看（默认只预览，-Force 才写）
│     ├─ find.ps1         全文检索
│     ├─ doc-index.ps1    文件清单 / 标题索引
│     ├─ check-docs.ps1   体积 vs 上限、开场预算、每日快照
│     ├─ lint.ps1         相对链接 / 工具引用 / 未来日期
│     ├─ selftest.ps1     出题、算 hash、记账
│     └─ snapshot.ps1     整目录快照（保留 30 天）
├─ plugin/
│  └─ selftest-gate/      DSH 插件：没记满分前挡住工具
├─ scripts/
│  └─ privacy-scan.ps1    推送前扫隐私/凭据
└─ docs/                  设计说明、踩坑清单、搭建与上传步骤
```

## 快速开始（Windows）

前置：Windows 10/11 + Windows PowerShell 5.1（系统自带）。不需要 Python、Node。

```powershell
# 1) 拷一份笔记库到你想放的位置（别直接在仓库里改）
Copy-Item -Recurse .\notes C:\notes

# 2) 看文件地图
C:\notes\tools\notes.cmd index

# 3) 出 10 题（第一次会显示"还没有记录"）
C:\notes\tools\notes.cmd selftest

# 4) 体检查体积 / 链接
C:\notes\tools\notes.cmd check
```

第 3 步的预期输出：

```text
==== 自测（10 题） 2026-01-01 09:00 ====
上次成绩：尚无记录（第一次跑） ｜ 无基线
...
1. 用户希望你怎么称呼他？
...
```

答完对照 `notes\SELFTEST.md` §九 末尾的答案，然后记成绩：

```powershell
C:\notes\tools\notes.cmd selftest -Record 10/10
C:\notes\tools\notes.cmd selftest -Status
```

写入记忆（默认预览，加 `-Force` 才落盘）：

```powershell
C:\notes\tools\memory.cmd -Note "示例：Web 服务默认端口 8080" -Tag 工具
C:\notes\tools\memory.cmd -Note "示例：Web 服务默认端口 8080" -Tag 工具 -Force
C:\notes\tools\memory.cmd -Show 30
```

改占位符：`AGENTS.md` 里的 `<你的工作区>` / `<你的笔记根>`，`PERSONA.md` 里的 `<助手名>` / `<称呼>`。

## 自测（10 题）

自测检验的不是记忆，而是这四份文件写没写清楚：每道题都对应一条「缺了就会做错」的事实。答错时先改文件，再记成绩。

- 出题器只给题干；答案在同一份 `SELFTEST.md` 的「答案：」下面。
- 每次记账会算一遍开场要读的四份文件的 SHA256 前 12 位，下次开场告诉你"四份有没有变"。
- 第 2、6、8、10 题只要能说出该查哪份文件就算对——那四份本来不含领域细节。

详见 [docs/02-开场自测与闸门.md](docs/02-开场自测与闸门.md)。

## 闸门插件（可选）

光在提示词里写"先自测"不够，模型会跳过。`plugin/selftest-gate` 在工具层挡：分数没记下来之前，除读文件 / 跑自测 / 改笔记以外的工具全部拒绝。

```text
这一轮还没完成开场自测。先读 MEMORY.md、PERSONA.md、HANDOFF.md，再运行
`tools\notes.cmd selftest` 取 10 道题……
```

装法、配置、调试见 [plugin/selftest-gate/README.md](plugin/selftest-gate/README.md)。

## 设计取舍

- **为什么要 hash**：改了笔记但没重测，旧成绩就不作数；hash 变了会提示重测。
- **为什么记账要求先答题**：防止一条 `-Record 10/10` 直接放行；只数编号，不判对错（验不了）。
- **为什么 fail-open**：闸门自己出错时宁可放行，也不能把会话锁死。
- **为什么 `_bak/` 进 .gitignore**：成绩、日志、快照是本机状态，不该进版本库。

## 文档索引

| 文档 | 内容 |
|---|---|
| [01-四层记忆模型](docs/01-四层记忆模型.md) | 每层写什么、为什么这么分、三种典型失败 |
| [02-开场自测与闸门](docs/02-开场自测与闸门.md) | 出题器、hash、插件生命周期、两个真实踩坑 |
| [03-文档体检与体积预算](docs/03-文档体检与体积预算.md) | 上限怎么定、超线怎么删、快照与 lint |
| [04-事实对账与内容审计](docs/04-事实对账与内容审计.md) | 事实过期怎么发现、每周审计清单 |
| [05-Windows踩坑清单](docs/05-Windows踩坑清单.md) | BOM、PS 5.1、.cmd 编码、拼接、多帧 zstd |
| [06-从零搭一套](docs/06-从零搭一套.md) | 六步落地 + 验收清单 |
| [07-隐私与脱敏清单](docs/07-隐私与脱敏清单.md) | 开源前要删什么、怎么复查 |
| [08-上传到 GitHub](docs/08-上传到GitHub.md) | 网页 / 命令行 / PAT / SSH / 代理 |

## 隐私

这个仓库里的笔记**全部是模板和示例**，不含任何真实个人数据：没有真名、账号、聊天记录、家庭信息或凭据。发布前用 `scripts/privacy-scan.ps1` 扫过一遍。

如果你要拿它记录自己的东西：先读 [docs/07-隐私与脱敏清单.md](docs/07-隐私与脱敏清单.md)，并且**永远不要把 `_bak/`、凭据文件、聊天记录提交进仓库**。

## License

MIT，见 [LICENSE](LICENSE)。

---

<details>
<summary>English</summary>

**YOS** is a plain-text, cross-session memory system for AI coding assistants. Four layered Markdown files (rules, facts, history, persona) with hard byte budgets, a 10-question opening self-test, and an optional DSH plugin that blocks tools until the test score is recorded. No model calls, no dependencies — just PowerShell 5.1 and Markdown.

Start with `notes/tools/notes.cmd selftest` and read `docs/`.

</details>
