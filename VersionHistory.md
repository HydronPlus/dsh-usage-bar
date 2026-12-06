# 版本历史

## [B-v0.4.0] — 2026-12-06

<details open>
<summary>B-v0.4.0（最新版本，默认展开）</summary>

### 新增

- 全自动交接：`/handoff` 后自动新建对话并直接发送读取清单，不再停在草稿里等待回车。
- 交接弹窗跟随新对话：两边显示同一条记录和同一进度，任意一侧关闭两边同步消失。
- 交接期间自动处理权限与计划档位，结束后恢复交接前的设置。
- 交接词记录继承的工作模式、项目位置与发布状态，新对话可直接沿用。
- 插件页显示名改为「dsh-usage-bar 累计输入进度条」，详情页改为简要介绍并启用新 logo。

### 变更

- 交接弹窗改用与顶部警告条一致的配色，位置对齐对话输入框中心，宽度收窄。
- 交接进度文案由「剩余步骤 x/y」改为「已完成 x/y」。

### 修复

- 对话输出过程中「标记停用」按钮点击无效的问题。
- 交接新建对话失败时回退为草稿，并恢复原对话的权限与计划档位。
- 取消交接后权限与计划档位不恢复的问题。
- 交接词里的加粗、引号或句号导致权限和工作模式解析失败的问题。
- 完成交接后切换对话再切回时重复弹出交接卡片的问题。
- 交接失败与交接收尾异常现在会写入 `debug.log` 并给出可见提示，不再静默。

### 文档

- README 中英文流程图换为 archify 生成的交互版：正文显示 SVG，`docs/assets/how-it-works.html` 可下载后打开。

</details>

## [B-v0.2.1] — 2026-12-05

<details>
<summary>B-v0.2.1</summary>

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
