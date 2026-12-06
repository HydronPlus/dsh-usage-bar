# Official Release-v1.0.0 · 2026.12.6

The first official release. Handoff prompts are now a read-only fixed header plus an editable body, the Configure card uses native DSH controls, and the warn / danger colour pickers are gone — colours stay hand-edited in `tint.json`.

## English

<details open>
<summary>English</summary>

### Highlights

- Handoff prompts are split into a read-only fixed header and an editable body. The body can be personalised while the path, title, mode and read-only first round stay intact.
- Variables are written as `[/path]`, `[/title]`, `[/mode]`, `[/permission]`, `[/cwd]` and `[/agents]`, listed next to each editor. The previous `{filePath}`-style placeholders still work.
- A new "Custom prompts (experimental)" switch sits above the prompts. It is off by default; when off, the built-in bodies are used and the editors stay locked.

### Addition

- "Update available" button in the plugin detail header: checks the latest npm version on open and updates the plugin in one click.
- Native segmented control for the old conversation's post-handoff action, plus skeleton placeholders and "Interface / Handoff / Sources" section titles in the Configure card.
- Version and grade badge in the detail header, and a `/context-meter/about` version route.

### Changed

- The Configure card no longer shows the warn / danger colour pickers. Colours remain editable in `tint.json`; the threshold preview and sliders are unchanged.
- The save button is now segmented: it briefly turns green after saving, then shows "Up to date". The reset button is tinted red.
- When the top bar is hidden, the threshold preview becomes a short hint and the sliders are disabled.
- Prompt editors are stacked vertically and taller (`rows` 5, minimum height 96px).

### Fixed

- The Configure card could stay hidden on some DSH versions because of hook-count changes and generator-style slot registrations.
- The detail header and Configure card could miss the plugin subject, hiding the version badge.
- `tintConfig` missed several fields, which turned text white and made the bar fill transparent.
- The two prompt editors could be squeezed side by side with too little height.
- "Mark disabled" was selectable while the feature was off; it now falls back to "Do nothing".

### Upgrade

```bash
dsh plugin --profile <profile> add dsh-usage-bar@1.0.0
```

After upgrading, reload the page to see the new Configure card. Colours are edited in `tint.json`.

### Known limitations

- The colour pickers were removed on purpose; colour customisation is `tint.json`-only for now.
- Interface changes accumulated in the alpha builds still need a final on-device pass after restarting DSH.

</details>

---

## 简体中文

<details>
<summary>简体中文</summary>

### 亮点

- 交接提示词拆成「只读固定头 + 可编辑要求段」：路径、标题、工作模式和第一轮只读段由程序固定，只改自己需要的部分。
- 变量统一写成 `[/path]`、`[/title]`、`[/mode]`、`[/permission]`、`[/cwd]`、`[/agents]`，编辑框左侧直接列出；旧的 `{filePath}` 写法继续兼容。
- 提示词上方新增「自定义提示词（实验性）」开关，默认关闭；关闭时使用内置要求段，输入框保持锁定。

### 新增

- 详情页标题右侧「有可用更新」按钮：打开详情页时检查 npm 最新版本，一键更新插件。
- 配置卡改用 DSH 原生分段控件（交接后旧对话处理），首次打开显示骨架占位，并加入「界面 / 交接 / 数据源」分组标题。
- 详情页显示版本号与档位徽章，`/context-meter/about` 提供版本信息。

### 变更

- 配置卡不再显示「预警颜色」「危险颜色」取色器；颜色仍在 `tint.json` 里手改，阈值预览和滑块不变。
- 保存按钮改为分段样式，保存成功后短暂变绿并显示「已是最新」；「恢复默认设置」改为淡红按钮。
- 顶部进度条关闭时，阈值预览换成文字提示，相关滑块置灰。
- 提示词输入框改为纵向排列并加高（`rows` 5，最小高度 96px）。

### 修复

- 部分 DSH 版本下配置卡不显示：修复 hooks 数量变化与 generator 风格 slot 注册被丢弃的问题。
- 详情页标题与配置卡识别不到插件主体，版本徽章不显示。
- `tintConfig` 漏字段导致文字变白、进度条填充透明。
- 两个提示词输入框被挤成并排、高度不足。
- 「标记停用」功能关闭时仍可选，现在会自动回退「不处理」。

### 升级

```bash
dsh plugin --profile <profile> add dsh-usage-bar@1.0.0
```

升级后刷新页面即可看到新的配置卡；颜色在 `tint.json` 里改。

### 已知限制

- 颜色取色器本轮被移除，颜色暂时只能手改 `tint.json`。
- 之前 Alpha 版累积的界面改动仍需要在重启 DSH 后做一次最终实机确认。

</details>
