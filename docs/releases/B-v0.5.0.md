# Beta Release-v0.5.0 · 2026.12.6

The Configure card gains handoff, source and colour-hint switches, and the release is promoted to Beta.

## English

<details open>
<summary>English</summary>

### Addition

- A text colour hint switch: turning it off keeps the header text and session titles in their default colour even in the warn / danger zones.
- A handoff switch plus a post-handoff action for the old conversation: do nothing, mark disabled, or archive.
- Editable handoff prompts for the old and the new conversation, with `{filePath}`, `{permission}`, `{agentPreset}`, `{cwd}` and `{title}` placeholders.
- Data-source switches for `dsh-context` and `dsh-cost-meter`; a missing plugin is detected, shown as off and flagged in the card.
- With the header bar off, the meter still shows the token count and percentage as text.

### Changes

- The Configure card no longer prints the "takes effect in a few seconds" hint; a saved card shows "Up to date".
- "Restore defaults" is now a pale red button next to Save.
- The threshold preview triangles point the same way as the reference layout.

### Fixes

- The Configure card and version badge did not show on some DSH versions because the subject name now comes from the bundle `pkg`.

### Documentation

- README (EN / ZH) and OVERVIEW describe the new settings.

</details>

## 简体中文

<details>
<summary>简体中文</summary>

### 新增

- 文字颜色提示开关：关闭后即使处于黄/红区，顶部文字与会话标题也保持默认白色。
- 交接指令开关，以及交接后旧对话处理：不处理 / 标记停用 / 归档会话。
- 旧对话、新对话两段可编辑的交接提示词，支持 `{filePath}`、`{permission}`、`{agentPreset}`、`{cwd}`、`{title}` 占位符。
- `dsh-context` 与 `dsh-cost-meter` 数据源开关；未安装时自动关闭并提示。
- 关闭顶部进度条后，进度条位置仍显示 token 与百分比文字。

### 变更

- 配置卡不再显示「保存后几秒内生效」；保存后按钮显示「已是最新」。
- 「恢复默认设置」改为保存按钮旁的淡红色按钮。
- 阈值预览三角方向与示意图一致。

### 修复

- 部分 DSH 版本上配置卡与版本徽章不显示（subject 名称改为从 bundle `pkg` 读取）。

### 文档

- README 中英文与 OVERVIEW 补充新设置说明。

</details>
