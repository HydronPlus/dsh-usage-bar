# dsh-usage-bar 累计输入进度条

在 DSH 会话头部显示一条常驻进度条，表示本会话累计计费输入 token 占窗口（默认 500M）的比例；接近阈值时提醒你新开对话。

## 主要功能

- **顶部进度条**：显示累计输入 / 窗口、百分比与预警线，每 6 秒刷新。
- **侧栏标题变色**：会话列表按同一口径由黄变红，一眼看出哪些对话接近上限。
- **标记停用**：悬停会话行出现的 ∅ 按钮，只影响显示，不删除、不归档对话。
- **交接命令**：`/handoff` 生成交接文件并自动开新对话；`/handoff-file` 只写交接文件。

## 数据来源

按优先级合并三处数据，取较大值：

1. cost-meter 账本 `~/.dsh/storages/cost-meter/ledger.json`，覆盖全部历史会话；
2. billion-context 的 `/__bili/stats`，可选，装了才用；
3. 插件自采文件 `~/.dsh/storages/dsh-usage-bar/usage.json`，兜底，只统计启用后的新回合。

阈值、窗口与显示开关可在插件详情页底部的「配置」卡里改（顶部进度条、token / 百分比、轮询间隔、进度条长度、`window` 上限 1000M、绿 / 黄 / 红三个阈值——滑块或彩色预览图上可拖拽的三角点，M token 与百分比联动、侧栏着色、标记停用按钮），改动即时写进 `tint.json`、5 秒内生效；颜色（`warnColor` / `dangerColor`）仍在 `tint.json` 里手改。B-v0.5.0 起配置卡还提供文字颜色提示开关、交接指令开关（旧对话处理三选一与两段交接提示词：框外固定头不可改、只改框内要求段；A-v0.5.11 起框上方有「自定义提示词」开关，默认关闭、带实验性标签，关闭时用内置要求段且不可编辑）、两个数据源开关（缺失插件自动标灰）。

## 使用

安装并启用后默认开箱可用；需要调整显示时，在插件详情页底部的「配置」卡里改。数值口径、侧栏颜色规则与交接命令的完整说明见 README。

## 更多

- [README](https://github.com/HydronPlus/dsh-usage-bar#readme)
- [技术说明](https://github.com/HydronPlus/dsh-usage-bar/blob/main/docs/DETAIL.md)
- [版本历史](https://github.com/HydronPlus/dsh-usage-bar/blob/main/VersionHistory.md)
- [发布记录](https://github.com/HydronPlus/dsh-usage-bar/releases)

版本号见版本历史与发布记录。
