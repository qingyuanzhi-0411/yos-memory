# 更新日志

## v1.0.0 — 2026-12-12

首个三端正式版。

- **三端核心**：`notes/tools/yos.py`（Python 3.8+，仅标准库）+ Windows `notes.cmd` / macOS·Linux `notes` 两个薄入口
- **命令**：find / index / mem / check / lint / selftest / snapshot / help
- **记忆模板**：四层 Markdown（AGENTS / MEMORY / PERSONA / HANDOFF）+ WORKSPACE、SELFTEST、领域文件示例
- **开场自测**：10 题 + 20 题回归，成绩写 `_bak/selftest-state.json`
- **闸门插件**：`plugin/selftest-gate`，路径可配置，同时支持 pwsh / bash / sh
- **发布前检查**：`scripts/privacy_scan.py`，扫证件号 / 手机号 / 邮箱 / token / 私钥
- **文档**：01–09（含三端命令对照），README 三端快速开始
- **CI**：GitHub Actions 矩阵（ubuntu / macOS / Windows），每次 push 跑模板命令 + 隐私扫描
- **许可**：代码 MIT，文档与笔记模板 CC BY 4.0

已知限制：macOS 只在 GitHub 的 `macos-latest` runner 上跑过，没有真机手动验证；闸门插件只在 DSH 上验证。
