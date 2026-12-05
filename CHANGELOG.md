# 版本记录

## [B-v0.2.1] — 2026-12-05

<details open>
<summary>B-v0.2.1（最新版本，默认展开）</summary>

### 变更

- logo 改为 208×208 正方形白底：图标下移、文字上移，「dsh-usage-bar」与图标居中对齐。
- Release 正文的英文与简体中文都改为可折叠，英文默认展开。
- 中文 README 文档表补「发布记录」入口；布局实际截图移到简介第一段之后。

### 修复

- logo 在黑色背景不可见、文字偏低导致整体显得过长的问题。

</details>

## [B-v0.2.0] — 2026-12-05

<details>
<summary>B-v0.2.0</summary>

### 新增

- 自采用量数据源：host 监听 DSH `assistant/message` 的 `usage`，写入 `~/.dsh/storages/dsh-usage-bar/usage.json`；cost-meter 与 billion-context 都缺失时进度条仍有数据，三源合并取较大值。
- 旧对话回填：警告条提供「统计历史Tokens」，扫描当前会话日志把历史用量补进基线，显示真实进度与「取消」。
- `tint.json` 新增 `warnColor` / `dangerColor`，顶栏与侧栏共享颜色。

### 变更

- 顶栏与侧栏统一以 `tint.json` 的 `window` 为上限：百分比、空态 `-- / 上限` 与预警点都随它变化。
- 顶栏轨道警示区按 `warn` / `danger` 动态定位；绿色档（0–40%）未覆盖部分显示绿色斜纹。
- 警告条从顶栏移到对话区上方居中；文案改为「dsh-usage-bar」，按钮改为「统计历史Tokens」。
- 窄屏（≤1100px）隐藏顶栏文字标签，避免 header 被裁。
- 包名由 `dsh-context-meter` 改为 `dsh-usage-bar`，补齐 npm 发布元数据。

### 修复

- 回填进度按后端真实进度增长；填充期间显示「统计中」和「取消」，到 100% 才显示「完成」，再停留约 1 秒让警告消失。
- `/handoff` 新会话引导不再硬编码旧工作区路径（`cwd/Config/AGENTS.md` 等）。

</details>

## [R-v0.1.0] — 2026-12-05

<details open>
<summary>R-v0.1.0（最新 Release，默认展开）</summary>

首个公开发布版本（npm `dsh-usage-bar` + GitHub `HydronPlus/dsh-usage-bar`）。

### 新增

- 顶栏「累计计费输入 Tokens」进度条：读取 cost-meter 账本，billion-context 的 18787 端口可用时按会话合并补充，显示用量、上限与百分比。
- 侧栏会话标题按占用率着色。
- 会话标记停用：`disabled.json` 持久化，行内 ∅ 按钮切换，重启 DSH 后仍生效。
- `/handoff` 交接指令：生成交接文档，原对话自动标记停用。
- host 路由与中英文 locale。

### 已知限制

- billion-context 未运行（18787 端口不可用）时只退化到 cost-meter 账本。
- 侧栏着色依赖 DOM 结构，宿主改版后这里最先失效。
- 仅当会话占用率 ≥60% 时才着色。

</details>
