# YOS · Yesterday-OS

[![ci](https://github.com/qingyuanzhi-0411/yos-memory/actions/workflows/ci.yml/badge.svg)](https://github.com/qingyuanzhi-0411/yos-memory/actions/workflows/ci.yml)
![python](https://img.shields.io/badge/python-3.8%2B-blue)
![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)
![Author](https://img.shields.io/badge/Author-Vocational%20Student-orange)

> **让 AI，记住你的昨天。**

> **v1.0.1** · 2026-12-12 · 三端正式版（Windows / macOS / Linux）

一套纯文本、跨会话的记忆系统，给 AI 编程助手用：四层 Markdown 笔记 + 开场自测 + 文档体检 + 可选的工具闸门。
不调用模型、不花 token；只依赖 Python 3 标准库，Windows、macOS、Linux 跑同一份核心。

![YOS 终端演示：notes selftest 与 notes check](docs/assets/demo-selftest.png)

## 它解决什么

模型的上下文窗口每次会话都会清空。大多数「AI 记不住」不是模型笨，而是**没人把该记的东西写下来、也没人检查它是否还成立**。

YOS 的做法很土：把记忆写成 Markdown，按四层分开；每份文件有体积上限；每次开场先自测，答不上来就不许开工；每次改完跑一遍体检。工具全部可读、可改、可审计。

- **四层记忆**：规矩（`AGENTS.md`）、事实（`MEMORY.md`）、人设（`PERSONA.md`）、历史（`HANDOFF.md`）。
- **开场自测**：10 道题，从 `SELFTEST.md` 出，答完记账；闸门插件可以在工具层强制。
- **文档体检**：单份上限、开场总预算、断链、未来日期、每日快照。
- **发布前隐私扫描**：`scripts/privacy_scan.py`，扫身份证/手机号/邮箱/token/私钥。

![YOS 笔记清单与记忆条目：notes index 与 mem -Show](docs/assets/demo-index-mem.png)

*真实输出：模板 `notes/` 跑 `notes index` 与 `mem -Show 3`；条目为虚构示例。*

## 三端支持

| | Windows | macOS | Linux |
|---|---|---|---|
| 入口 | `tools\notes.cmd` | `tools/notes` | `tools/notes` |
| 核心 | `tools/yos.py`（同一份） | 同左 | 同左 |
| 依赖 | Python 3.8+ | Python 3.8+ | Python 3.8+ |
| 换行 | `.cmd` CRLF，其余 LF | LF | LF |
| 调度 | 任务计划程序 | cron / launchd | cron / systemd timer |
| 闸门工具 | `pwsh` | `bash` / `sh` | `bash` / `sh` |

命令里的 `tools/notes`：Windows 换成 `tools\notes.cmd`，参数完全一样。
详细对照见 [docs/09-三端命令.md](docs/09-三端命令.md)。

## 目录结构

```text
yos-memory/
├─ notes/                    模板：整个拷成你的笔记根
│  ├─ AGENTS.md              规矩，宿主每会话自动加载
│  ├─ MEMORY.md              事实与教训（≤6 KB）
│  ├─ PERSONA.md             助手人设、称呼、口吻
│  ├─ HANDOFF.md             交接：现状只改，历史只加
│  ├─ WORKSPACE.md           目录 / 工具 / 路由表，按需读
│  ├─ SELFTEST.md            10 题 + 20 题题库（含答案）
│  ├─ 示例-领域文件.md        领域文件写法示例
│  ├─ tools/
│  │  ├─ yos.py              核心：find / index / mem / check / lint / selftest / snapshot
│  │  ├─ notes.cmd           Windows 入口
│  │  └─ notes               macOS / Linux 入口
│  └─ _bak/                  成绩、日志、快照、版本备份（不进 git）
├─ plugin/                   可选 DSH 插件
│  ├─ selftest-gate/         没记满分就挡工具
│  ├─ handover-nudge/        写完文件后提醒检查交接文档
│  ├─ correction-catcher/    用户纠正时提醒先记一行
│  └─ yos-presets/           两套 agent preset 示例
├─ scripts/privacy_scan.py   推送前扫隐私/凭据
├─ docs/                     01–09 设计说明与操作手册
├─ README.md / LICENSE / .gitignore
```

## 快速开始

前置：Python 3.8+。检查：`python3 --version`（Windows：`py -3 --version`）。

### macOS / Linux

```sh
# 1) 拷模板到笔记根
mkdir -p ~/notes ~/workspace
cp -R ./notes/. ~/notes/

# 2) 填占位符（见 docs/06）
grep -RIn --include='*.md' -E '<你的工作区>|<你的笔记根>|<助手名>|<称呼>' ~/notes

# 3) 跑命令
~/notes/tools/notes index
~/notes/tools/notes find 标签
~/notes/tools/notes selftest
~/notes/tools/notes check

# 4) 把规矩链到工作区，让宿主自动加载
ln -s ~/notes/AGENTS.md ~/workspace/AGENTS.md
```

### Windows

```powershell
mkdir "$HOME\notes", "$HOME\workspace" -Force | Out-Null
Copy-Item -Path ".\notes\*" -Destination "$HOME\notes" -Recurse -Force

& "$HOME\notes\tools\notes.cmd" index
& "$HOME\notes\tools\notes.cmd" selftest
& "$HOME\notes\tools\notes.cmd" check

New-Item -ItemType SymbolicLink -Path "$HOME\workspace\AGENTS.md" -Target "$HOME\notes\AGENTS.md"
```

完整六步（含闸门插件、20 题回归、常见问题）见 [docs/06-从零搭一套.md](docs/06-从零搭一套.md)。

## 命令

```sh
notes find <关键词> [-Context N] [-Title] [-Max N]   在全部 md 里搜字面
notes index [-Full]                                 文件清单；-Full 展开标题
notes mem [-Show N]                                 最近 N 条记忆
notes mem -Note "..." [-Tag 环境] [-Force]          预览 / 写入记忆
notes check [-NoSnapshot]                           体积体检，随后跑 lint
notes lint [-Max N]                                 断链 / 缺脚本 / 未来日期
notes selftest [-Full] [-Record N/10] [-Status]     出题 / 记分 / 看状态
notes snapshot [-Force]                             整目录快照（保留 14 天）
```

不需要模型，也不产生 token 费用。

## 文档

| 文档 | 内容 |
|---|---|
| [01-四层记忆模型](docs/01-四层记忆.md) | 四份文件各管什么、怎么分工 |
| [02-开场自测与闸门](docs/02-开场闸门.md) | 10 题从哪来、闸门怎么挂 |
| [03-文档体检与体积预算](docs/03-文档体检.md) | 上限、开场预算、快照、lint |
| [04-事实对账与内容审计](docs/04-内容审计.md) | 易变事实怎么对账、10 项审计 |
| [05-Windows踩坑清单](docs/05-Windows踩坑清单.md) | BOM、PS 5.1、.cmd 编码、多帧 zstd |
| [06-从零搭一套](docs/06-从零搭一套.md) | 六步安装（三端） |
| [07-隐私与脱敏清单](docs/07-隐私脱敏.md) | 发布前查什么 |
| [08-上传到GitHub](docs/08-上传到GitHub.md) | 网页 / git / SSH 三条路 |
| [09-三端命令](docs/09-三端命令.md) | Windows / macOS / Linux 速查 |

## 插件

`plugin/` 里有四个可选的 DSH 插件，各有自己的 README。列表和配置见 [plugin/README.md](plugin/README.md)。

- **`plugin/selftest-gate`**：没记下 10/10 之前，除读文件、跑自测、改笔记外的工具调用都会被拒。
  路径用 `YOS_NOTES` / `YOS_WORKSPACE` 或插件目录的 `config.json` 指定，三端通用；细节见
  [plugin/selftest-gate/README.md](plugin/selftest-gate/README.md) 和 [docs/02](docs/02-开场闸门.md)。
- **`plugin/handover-nudge`**：成功写文件后，在回合收尾时提醒一次检查交接文档、共同记忆与可复用的领域文档，以及项目的收尾自检、全部脚本/插件审计与升级后的既有插件和自定义预设健康。
  `workspace` 可留空用于所有会话，日志默认关；可独立用于任何项目。
- **`plugin/correction-catcher`**：用户纠正你时，下一步插一条「先记一行」的提醒。
  日志默认关（会记用户原话，开了要注意隐私）；可独立用于任何项目。
- **`plugin/yos-presets`**：两套 agent preset 示例（账房 / 陪聊），是 YOS 模板的**示例**，需按自己的文件名与口吻改。

## 隐私

这个仓库里的笔记**全部是模板和示例**，不含真实个人数据：没有真名、账号、聊天记录、家庭信息或凭据。
发布前用 `python3 scripts/privacy_scan.py --root .` 扫一遍（Windows：`py -3 scripts\privacy_scan.py --root .`），再过一遍 [07-隐私与脱敏清单](docs/07-隐私脱敏.md)。

## 关于作者

中职学生，不会编程。这套系统是我用自然语言和 AI 一起迭代出来的——所以文档尽量写成非程序员也能照着做的样子。

但“能跑”不靠感觉：三端 CI、开场自测、发布前隐私扫描都在跑。不会写代码，也能维护一套属于自己的记忆系统。

## 许可

- **代码**（`notes/tools/`、`plugin/`、`scripts/`、`.github/`）：**MIT**，见 [LICENSE](LICENSE)。
- **文档与笔记模板**（`docs/`、`notes/*.md`、`README.md`）：**CC BY 4.0**，见 [LICENSE-docs.txt](LICENSE-docs.txt)；转载或改编请署名 “YOS contributors” 并链接本仓库。

---

**English**：YOS (Yesterday-OS) is a plain-text, cross-session memory system for AI coding assistants.
Four layered Markdown files (rules, facts, persona, history), a ten-question opening self-test, document budget checks, daily snapshots, and an optional DSH tool gate.
Runs on Windows, macOS and Linux with the same Python 3 core: `tools/notes.cmd` on Windows, `tools/notes` elsewhere.
Start with `tools/notes selftest` and read `docs/`.
