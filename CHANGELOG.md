# 更新日志

## 未发布

- `plugin/correction-catcher` 1.0.1：放在 `<DSH 根>/tools/dsh-plugins/<插件>` 时，相对 `workspace` / `logFile` 自动按该根解析（经 junction 加载也能找到真实安装位置）；可用 `YOS_ROOT` 显式覆盖，绝对路径与 `~` 语义不变；补根解析断言与说明
- `plugin/handover-nudge` 1.0.6：同样支持按插件物理位置推导安装根，相对 `workspace` / `logFile` 随根解析；`YOS_ROOT` 优先，绝对路径不变；补根解析测试与配置说明
- `plugin/selftest-gate` 1.1.2：笔记根/工作区根可来自 `YOS_ROOT` 或按 `<DSH 根>/tools/dsh-plugins/<插件>` 的真实路径推导（环境变量、`config.json` 仍优先）；只给根时默认 `<根>/notes`、`<根>/workspace`，仓库副本仍回落 `~/notes`；补对应测试与 README
- `scripts/privacy_scan.py`：文本扫描后缀补入 `.log`，让日志扩展名的文本也进隐私检查
- `plugin/handover-nudge` 1.0.5：默认提醒升级为“先落盘＋十问”，新增共同记忆／关系记忆回顾：只留值得长期保存的片段，技术待办和流水账不凑数；有候选先报时间、事情、关键说法、拟写位置，经用户同意再写，否则说没有候选；同步测试、README 与描述
- `plugin/handover-nudge` 1.0.4：默认提醒补上自定义 agent preset／模式的健康与可见性检查——某行已加载或启用不等于整条预设可用；同步测试、README 与描述
- `plugin/handover-nudge` 1.0.3：默认提醒同步到“先落盘＋九问”；补上 DSH 本体或运行环境升级、换机后的既有插件兼容与升级检查（不兼容或待升级如实记待办，升级后确认重新加载）；更新测试与文档
- `plugin/handover-nudge` 1.0.2：默认提醒同步“先落盘＋八问”；加入通用模板候选先列清单、用户点头才动，以及改动/启用的脚本、插件、外部依赖要回归或真实主流程并说明验证覆盖；补测试
- `plugin/handover-nudge` 1.0.1：默认收尾提醒加入“按项目收尾自检清单逐项过”和“全部脚本与插件（不只插件）审计”；保留 `includeDomainDocCheck` 开关并补测试
- 新增 `plugin/handover-nudge`：成功写文件后，在回合收尾时提醒一次检查交接文档与可复用的领域文档；只提醒不写盘，带配置与测试
- 新增 `plugin/correction-catcher`：用户纠正时下一步插一条「先记一行」提醒；可选本地日志（默认关），带配置与测试
- 新增 `plugin/yos-presets`：两套 agent preset 示例（账房 / 陪聊）；提示词和文件名是占位，不算通用市场插件
- README 的插件段补全；`plugin/README.md` 汇总四个插件的用途与配置
- CI 的三端矩阵增加两个独立插件的 Node 测试
- 每日快照保留期 30 → 14 天（README / docs/03 / notes/tools/yos.py）
- 补上 `notes check` 的版本轮替：超线 / 接近上限的 md 每天复制到 `_bak/<YYYY-MM-DD>_<文件名>`；`notes snapshot` 清理 14 天前的 `_bak/<日期>_*.md` 版本备份（原文档写了“体检自带版本轮替”，代码此前没实现）
- `docs/04`：第 5 项补「对外分发包有改动时，当周实际跑一次安装/还原」，补上「只核 hash」抓不到的安装层问题
- `docs/04`：第 6 项要求发布前当场重跑隐私门、把退出码与命中数写进记录，并补了踩坑说明
- README：版本行同步到 v1.0.1；新增「笔记清单 + 记忆条目」演示图（`docs/assets/demo-index-mem.png`）
- 本次只推 main，不新增 tag / Release；`v1.0.1` 仍是最近正式版（三个插件包的补丁版本号已各自更新）

## v1.0.1 — 2026-12-12（文档更新）

- `docs/04`：审计第 8 项扩到「笔记区外的辅助件」，并要求改名后的引用跟磁盘实际名字一致
- `docs/04`：新增 §七「结论的样本被污染」——多个变量同时变时，先做单变量复验再落规则
- `docs/02`：补「DSH 升级后闸门不生效」的排查（插件 peer 版本范围 → 装放宽范围的新版）

## v1.0.0 — 2026-12-12

首个三端正式版。

- **三端核心**：`notes/tools/yos.py`（Python 3.8+，仅标准库）+ Windows `notes.cmd` / macOS·Linux `notes` 两个薄入口
- **命令**：find / index / mem / check / lint / selftest / snapshot / help
- **记忆模板**：四层 Markdown（AGENTS / MEMORY / PERSONA / HANDOFF）+ WORKSPACE、SELFTEST、领域文件示例
- **开场自测**：先答 10 题（另有长版本回归，20 题），成绩写 `_bak/selftest-state.json`
- **闸门插件**：`plugin/selftest-gate`，路径可配置，同时支持 pwsh / bash / sh
- **发布前检查**：`scripts/privacy_scan.py`，扫证件号 / 手机号 / 邮箱 / token / 私钥
- **文档**：01–09（含三端命令对照），README 三端快速开始
- **CI**：GitHub Actions 矩阵（ubuntu / macOS / Windows），每次 push 跑模板命令 + 隐私扫描
- **许可**：代码 MIT，文档与笔记模板 CC BY 4.0

已知限制：macOS 只在 GitHub 的 `macos-latest` runner 上跑过，没有真机手动验证；闸门插件只在 DSH 上验证。
