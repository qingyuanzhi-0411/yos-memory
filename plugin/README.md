# 插件

这个目录里是四个可选的 DSH 插件，各有自己的 `package.json`、`cordis.patch.yml`、图标和 README。
它们都采用同样的安装方式：把对应的**子目录**作为 bundle 加进 DSH（或从插件管理/市场安装）。
本目录本身不是 bundle；下面才是。

| 子目录 | 包名 | 做什么 | 面向 |
|---|---|---|---|
| [`selftest-gate`](selftest-gate/) | `dsh-selftest-gate` | 没记下满分自测之前，除读文件/跑自测外，工具调用会被拒 | YOS 模板 / 可以改配置用 |
| [`handover-nudge`](handover-nudge/) | `dsh-handover-nudge` | 成功写文件后，在回合收尾时提醒一次检查交接与共同记忆候选、领域文档候选、项目收尾自检、全部脚本/插件审计，以及升级后的既有插件与自定义预设健康 | 可独立使用 |
| [`correction-catcher`](correction-catcher/) | `dsh-correction-catcher` | 用户纠正你时，下一步插一条「先记一行」的提醒；可选本地日志 | 可独立使用 |
| [`yos-presets`](yos-presets/) | `dsh-yos-presets` | 两套 agent preset 示例：账房（核对/验收/收尾）与陪聊（同工具、更软口吻） | YOS 模板的**示例** |

## 配置

四个插件都可以在各自目录放 `config.json`（已在根 `.gitignore` 里忽略）。
样例和字段说明在各子目录的 `config.example.json` / `README.md`。
`handover-nudge` 和 `correction-catcher` 的两个独立插件不需要笔记目录也能工作。

## 测试

```sh
node plugin/handover-nudge/test.mjs
node plugin/correction-catcher/test.mjs
```

`selftest-gate` 与 `yos-presets` 是 YOS 模板配套：前者已有自己的 README 与配置，后者的提示词里都是占位，需按自己环境改。
它们不是通用市场插件；`yos-presets` 尤其不建议直接装进与 YOS 无关的 profile。

## 许可

代码 MIT，见仓库根 `LICENSE`。
