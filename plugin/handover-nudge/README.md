# handover-nudge（收尾提醒）

写完文件以后，模型常常直接收工，忘了把新事实/决定写进交接文档。
这个 DSH 插件在**回合即将关闭**时提醒一次：检查交接文档、有没有值得另立的领域文档、这轮新增里哪些可以提炼为通用做法且对别人有用，以及项目若有“收尾自检”清单就按它逐项过——**所有脚本资产（含插件和外部依赖）**也要审计，动过的要真跑，不能只看静态绿。DSH 本体或运行环境升级、换机之后，还要检查**已有插件是否仍兼容、有没有该升级的版本**；能升级的升级后确认重新加载，不能升级或暂不兼容的如实记为待办。项目用了自定义 agent preset 或模式时，也要检查**预设是否健康、在选择器里是否实际可见可选**；某一行显示已加载或启用，不代表整条预设能装配。如果你们另外维护共同记忆或关系记忆，也会提醒回顾有没有值得长期保存的片段：别拿技术待办或流水账凑数，有候选先报时间、事情、关键说法和拟写位置，经用户同意再写，没有就直说没有候选。

它**只提醒，不写任何文件**。提醒由 `agent.steer()` 发一条 notice，模型会多走一步来回应。

## 怎么触发

1. 当前会话是根会话（没有 `subagent` / `side` / `rewind` 的 `origin`），且 cwd 匹配 `workspace`（若设置了）。
2. 本会话成功执行过 `write` / `edit` / `apply_patch`（可由 `writeTools` 改）。
3. 回合即将关闭：`agent/turn-stopping`。
4. **每个会话最多提醒一次**。看会话里是否已有 `source.kind=handover-nudge` 的消息；有就不再发。

没有可靠的“对话完全结束”事件，所以实际会在**首次成功写文件的回合末**提醒，不一定等你最后一句。
只读工具、失败的写工具、纯聊天、子会话、其他 workspace 都不触发。

## 配置

在插件目录放 `config.json`（不提交；仓库的 `.gitignore` 已忽略它），或在 bundle 的 config 里传同名字段。
相对路径的 `workspace` / `logFile` 以插件所在 DSH 根为基准（插件放在 `<根>/tools/dsh-plugins/<插件>` 时自动推导，经 junction 加载也可）；可用 `YOS_ROOT` 显式指定根，绝对路径与 `~` 语义不变。
样例见 `config.example.json`：

```json
{
  "workspace": "~/workspace",
  "document": "HANDOFF.md",
  "logFile": "",
  "writeTools": ["write", "edit", "apply_patch"],
  "includeDomainDocCheck": true,
  "reminder": ""
}
```

| 字段 | 默认 | 说明 |
|---|---|---|
| `workspace` | `""` | 只在 cwd 完全匹配的根会话里生效；`""` = 所有根会话。支持 `~`。建议填写，避免在别的项目也提醒。 |
| `document` | `HANDOFF.md` | 提醒里提到的交接文档名；用来替换提醒模板里的 `{{document}}`。 |
| `logFile` | `""` | 可选。写事件日志（armed/reminded/skip-existing/error），只记事件，不记对话正文。 |
| `writeTools` | 上面三个 | 哪些工具成功后可进入“待提醒”。工具名以当前 DSH 为准。 |
| `includeDomainDocCheck` | `true` | 提醒里是否附带“可复用的流程/踩坑/脚本，考虑另立领域文档（先提，点头再建）”。 |
| `reminder` | 内置文案 | 自定义提醒正文；把 `{{document}}` 替换为文档名。设置后整段替换默认文案。 |

## 安装 / 关闭

本目录是标准的 DSH Host-only bundle（`package.json` 的 `dsh.bundle.patch`）。
在 DSH 插件管理中添加本目录/仓库子目录，或用 DSH 的插件安装入口安装即可（不同版本的按钮叫法可能不同）。
关掉：插件页停用，或把对应 patch 行的 `enabled` 设为 `false`。

## 验证

```sh
node --check index.js
node test.mjs
```

`test.mjs` 覆盖：成功写入才触发；只读/失败工具不触发；重复回合不重复提醒；workspace 不匹配/子会话不触发；历史 notice 去重；关闭领域文档句；自定义提醒模板；默认提醒含“十问 / 收尾自检 / 通用做法 / 真实主流程 / 脚本资产 / 已有插件兼容与升级 / 自定义预设健康与可见性 / 共同记忆候选与不凑数”且不再含“九问”；物理安装布局 / `YOS_ROOT` 根推导。

同源实现（相同的事件钩子）曾在 DSH 0.3.0-rc.4 上真实触发过一遍：`tools/result` 后 armed，回合收尾时收到一次 notice。
这个公开版是整理过的通用实现，以这里的单元测试为准。如果你改了工具名/事件，先确认本版本 DSH 仍支持 `agent/turn-stopping` 与 `agent.steer`。

## 边界与隐私

- 不联网、不读文件内容、不写记忆。只读会话的 header、消息 source 和工具名，用来判断是否触发与去重。
- 可选日志是本地普通文本，路径由你给。关闭 `logFile` 就不落盘。
- 提示词想让模型检查的内容可能不适合公开，可按自己需求改 `reminder`。默认提醒只提通用原则，不指定具体文件路径；项目自己的收尾自检清单由使用者的项目规则定义。
- 去重靠会话消息；notice 被上下文压缩并重启 DSH 后，可能再次提醒。

## 许可

MIT。欢迎改。
