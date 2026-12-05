# dsh-usage-bar: R-v0.1.0
Official Release-v0.1.0

- 版本名称：Official Release
- 版本号：R-v0.1.0
- 上一版：无（首个发布）
- 日期：2026-12-05

> 历史版本：这是启用 `Versions/` 规范前的发布，下面是摘要，完整细节见 `CHANGELOG.md` 的 `[0.1.0]`。

## 相较上一版的修改

### 新增

- 顶栏「累计计费输入 Tokens」进度条：读取 cost-meter 账本，billion-context 的 18787 端口可用时按会话合并补充，显示用量、上限与百分比。
- 侧栏会话标题按占用率着色：达到阈值（≥60%）时给标题上色；`debug.log` 记录 `tint` 上报。
- 会话标记停用：项目目录 `disabled.json` 持久化，行内 `∅` 按钮切换，停用行标题置灰、编号不受影响。
- `/handoff` 交接指令：生成交接文档，原对话执行后自动进入标记停用状态。
- host 路由：`GET /context-meter/{stats,contexts,disabled,handoff}`、`POST /context-meter/{disabled,tint}`。
- 中文与英文 locale（`locale/zh.json`、`locale/en.json`）。
- 测试：`node tests/smoke.mjs` 覆盖 host 两命令、六条路由、账本解析、client 三槽位与标题着色规则。

## 验证

- 当时 `node tests/smoke.mjs` 全绿。
- npm `dsh-usage-bar@0.1.0` 已发布；GitHub tag `v0.1.0` 已推送。

## 已知限制

- billion-context 未运行（18787 端口不可用）时只退化到 cost-meter 账本。
- 侧栏没有标题槽位，着色依赖 DOM 结构（行容器 class 含 `sessionRow`）。
- 仅当会话占用率 ≥60% 时才着色。

## 关联

- commit：`ea4c2f5`
- tag：`v0.1.0`
- Release：未建 GitHub Release；tag 链接：https://github.com/HydronPlus/dsh-usage-bar/tree/v0.1.0
