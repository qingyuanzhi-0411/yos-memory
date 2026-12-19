# yos-presets（YOS 模式示例）

这是 [YOS 记忆系统](../../README.md) 的 **agent preset 示例**，不是通用市场插件。
里面是给两套 DSH agent preset 的声明：**账房** `yos-keeper` 与 **陪聊** `yos-chat`；
名称、提示词和文件引用都是占位，用之前按自己的笔记模板改。

> 本目录只声明 preset 行，不含 Host 代码。DSH 版本升级后，里面列出的官方插件名/配置可能需要跟着改。

## 两套模式

- **账房 `yos-keeper`**：只做对账、验收、收尾，不接新活。有文件、终端、搜索可用；网页检索、Office、子代理、计划任务和插件管理类工具不在这个模式里。
  适合：按笔记对账、收尾时压缩文件、写交接、核对数字。
- **陪聊 `yos-chat`**：工具和注入跟标准模式一样（读写、联网、命令、子代理、计划任务都有），只把口吻调软。
  适合：不想被流程打断、想轻松聊两句的时候。

它们是示例——先读 `cordis.patch.yml` 里的两段 `prefix`。把 `<助手名>` 换成你的助手名，把 `PERSONA.md`/`MEMORY.md` 换成你实际用的笔记文件；
不需要的模式整条删掉即可。

## 安装

在 DSH 插件管理里从本目录/仓库子目录安装，然后**新开一个会话**，模式选择器里应该出现「账房」「陪聊」。
这是一个 YOS 模板配套的示例包；**不建议把它当通用插件上架**。没有做 marketplace 条目。

## 文件

- `cordis.patch.yml`：两个 preset 的声明（persona prefix + 工具/compaction 配置）。
- `locale/`、`icon.svg`：在插件管理里显示用。
- `package.json`：`dsh.bundle.patch` 指向 `cordis.patch.yml`。

## 改哪里

- 名字/描述：每个 preset 的 `name`、`description`，以及 `locale/*.json`。
- 口吻/工作守则：两段 `config.prefix`。
- 工具：各个 `plugins` 项。不需要的工具删行；注意有些插件名可能随 DSH 版本变化。
- 本包没有 `index.js`（不走运行时钩子），只声明 preset。

## 许可

MIT。
