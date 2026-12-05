# 变更记录

本文件记录 dsh-usage-bar（原项目名 ContextMeter）的版本变更。格式参考 Keep a Changelog，版本号遵循语义化版本。

## [Unreleased]

### 变更

- 包名由 `dsh-context-meter` 改为 `dsh-usage-bar`，并同步 `cordis.patch.yml` 的 `name`、`src/client.js` 的 ModuleLoader `id`、`scripts/install-profile.mjs` 的 `NAME`、`tests/smoke.mjs` 的断言。加载器按包名匹配模块工厂，四处必须一致，否则启动横幅报 `web boot: … did not activate`。
- `package.json` 补齐发布元数据：`author`、`repository`、`homepage`、`bugs`、`engines.dsh`，并去掉 `private`。
- `LICENSE` 版权署名改为 `Copyright (c) 2026 HydronPlus`。
- `README.md` 安装章节改写为 npm / GitHub / 本地 link 三种方式，新增「发布」章节。

### 文档

- 修正 `README.md` 手动安装里的 node 路径：去掉不存在的 `x64` 层，改为 `resources/runtime/primary-runtime/dependencies/…`。
- 修正 `README.md` 与 `docs/Development.md` 对按钮定位的描述：按钮注册在 `sidebar.workspaces.session.row.action` 槽位，槽位 `order: -100` 使它排在「…」之前；按钮自身的 CSS `order:-1` 只作用于动作区内部。
- 更新 `memory/Handoff.md` 中 7-Zip 工具的路径到 `C:\Agents Workspace\Shared\Tools\Unpack\`。

## [0.1.0] — 2026-12-05

首个公开发布版本（npm `dsh-usage-bar` + GitHub `HydronPlus/dsh-usage-bar`）。

### 新增

- 顶栏「累计计费输入Tokens」进度条：读取 cost-meter 账本，billion-context 的 18787 端口可用时按会话合并补充，显示用量、上限与百分比。
- 侧栏会话标题按占用率着色：达到阈值（≥60%）时给标题上色；`debug.log` 记录 `tint` 上报（每个会话首次着色时一条）。
- 会话标记停用：项目目录 `disabled.json` 持久化，行内 `∅` 按钮切换（排在「…」左侧），停用行标题置灰、编号不受影响，重启 DSH 后仍生效。
- `/handoff` 交接指令：生成交接文档，原对话执行后自动进入标记停用状态。
- host 路由：`GET /context-meter/{stats,contexts,disabled,handoff}`、`POST /context-meter/{disabled,tint}`。
- 中文与英文 locale（`locale/zh.json`、`locale/en.json`）。
- 测试：`node tests/smoke.mjs` 覆盖 host 两命令、六条路由的 GET/POST/405/400、账本解析、client 三槽位与标题着色规则。

### 已知限制

- billion-context 未运行（18787 端口不可用）时只退化到 cost-meter 账本，不视为错误。
- 侧栏没有标题槽位，着色依赖 DOM 结构（行容器 class 含 `sessionRow`），宿主改版后这里最先失效。
- 仅当会话占用率 ≥60% 时才着色，低占用会话不会产生 tint 日志。
