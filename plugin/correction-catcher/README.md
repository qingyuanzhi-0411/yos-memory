# correction-catcher（纠正即记）

用户说“不是这样的 / 你搞错了 / 记错了”的时候，光提醒自己“要记下来”不够——这个插件在下一步直接插一条 notice，把“先写「记：…」并落盘，再继续回答”送到模型眼前。

它**不写记忆文件**，只插入提醒；可选把命中的用户原话记进本地日志（默认关闭）。

## 怎么触发

在 `agent/pre-step` 检查本轮 claimed 的用户消息（只认 `source.kind=user`，不会把自己的 notice 当成用户；忽略引用符号 `>` 和句首空白）：

- 完整词表看 `index.js` 的 `ANYWHERE` / `LINE_START`；例如 `记错了` (wrong recall)、`你搞错了` (you got it wrong)、`不是这样` (not like that)，以及行首的 `不对` / `不是`。
- 也可通过 `extraPatterns` 增加自己的匹配（不区分大小写的普通文本）。

命中就在该用户消息后插一条 `source.kind=correction-catcher` 的提醒；如果本轮已经插过就跳过。
超过 `maxChars` 的长消息不扫（避免正常长文误触）。

## 配置

在插件目录放 `config.json`（不提交；仓库 `.gitignore` 已忽略），或在 bundle 的 config 里传同名字段。
相对路径的 `workspace` / `logFile` 以插件所在 DSH 根为基准（插件放在 `<根>/tools/dsh-plugins/<插件>` 时自动推导，经 junction 加载也可）；可用 `YOS_ROOT` 显式指定根，绝对路径与 `~` 语义不变。

```json
{
  "workspace": "~/workspace",
  "logFile": "",
  "reminder": "",
  "systemPrompt": "用户纠正你时，先写一行「记：…」并落盘，再继续回答。",
  "maxChars": 400,
  "extraPatterns": [],
  "includeDefaultPatterns": true
}
```

| 字段 | 默认 | 说明 |
|---|---|---|
| `workspace` | `""` | 只在该 cwd 的会话生效；`""` = 所有根会话。支持 `~`。 |
| `logFile` | `""` | 可选本地日志：`ISO 时间 + tab + 原话（200 字）`。**默认关闭**。 |
| `reminder` | 内置 | 插入的提醒正文；设置后整段替换。 |
| `systemPrompt` | 内置 | 每轮注入的短提醒；设为 `""` 可关掉。 |
| `maxChars` | `400` | 超过这个长度的用户消息不检查。 |
| `extraPatterns` | `[]` | 追加的普通文字匹配（大小写不敏感）。 |
| `includeDefaultPatterns` | `true` | 设为 `false` 可只用自己的 `extraPatterns`。 |

## 安装 / 关闭

本目录是标准 DSH Host-only bundle（`package.json` 的 `dsh.bundle.patch`）。
在 DSH 插件管理中添加本目录/仓库子目录，或用 DSH 的插件安装入口安装即可。
关掉：插件页停用，或把对应 patch 行的 `enabled` 设为 `false`。

## 验证

```sh
node --check index.js
node test.mjs
```

`test.mjs` 覆盖：中文默认命中、不命中、workspace / 子会话过滤、`extraPatterns`、关掉默认词、自定义提醒、已有 notice 去重、可选日志写入，以及物理安装布局 / `YOS_ROOT` 根推导。

## 边界与隐私

- 不联网、不读文件内容、不写记忆文件；只在会话里插一条 notice。
- 可选日志（`logFile`）会记录**用户原话的片段**，属于本地可能敏感的数据。默认关闭；开了以后注意权限和清理，别提交进 git。
- 只按词面匹配：宁可漏，不误伤普通提问；模型自己发现错误不会触发。
- 提醒假定项目有“记下来”的机制；没有的话请改 `reminder` 或别开。

## 许可

MIT。欢迎改。
