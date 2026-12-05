# dsh-usage-bar: B-v0.2.0

**Beta Release · 2026-12-05**

From v0.1.0 to B-v0.2.0: the progress bar now measures what it actually says it measures, survives without the optional data-source plugins, and can backfill an old conversation's history.

## 中文

### 新增

- **自采用量**：host 侧直接监听会话的 `assistant/message` 事件，把每条回复的 usage 写入 `~/.dsh/storages/dsh-usage-bar/usage.json`。不安装 `dsh-cost-meter` 或 `billion-context` 也能统计插件启用后的新用量。
- **历史回填**：旧对话首次启用时，黄色提示条里的「统计历史Tokens」会扫描该对话日志，按后端真实进度显示百分比，可随时取消；完成后写回顶栏并记录 `historyApplied`，同一条对话不再重复提示。
- **顶栏黄色提示条**：位置从顶栏 chip 移到对话 tab 行下方居中，不再和「费用明细」挤在一起。只有「仅统计新增」或「有历史可回填」时出现；回填中显示真实进度和「取消」，完成显示「完成」约 1 秒后自动消失。
- **侧栏会话标题着色**：按该会话的累计输入比例显示绿/黄/红，阈值和颜色由 `tint.json` 的 `warn` / `danger` / `warnColor` / `dangerColor` 控制。每行行首新增 ∅ 按钮，可把会话标记为停用（只压暗显示、加删除线，不删除对话）。
- **`window` 可配置**：顶栏百分比、400M/500M 预警点和侧栏着色统一使用 `tint.json` 的 `window`（默认 500M），改文件后约 5 秒生效。
- **README 配图**：四张按实际界面绘制的图——顶栏四态、侧栏停用、回填进度、`/handoff` 命令菜单。

### 修复

- 包名统一为 `dsh-usage-bar`（原 `dsh-context-meter`），`package.json`、`cordis.patch.yml`、client `load({ id })`、README 四处一致。
- 顶栏和侧栏的累计口径统一到同一个 `window`；tooltip 的预警点按窗口的 80% / 100% 换算，不再写死 400M / 500M。
- `/handoff` 生成的引导不再引用旧工作区的 `Config/AGENTS.md` 与 `Config/MEMORY/MEMORY.md`，改为全局 AGENTS、当前目录 AGENTS、README、MEMORY（若存在）。
- 顶栏在窄屏隐藏文字标签，进度轨道宽度自适应；侧栏着色缓存叶子节点，减少每 2.5 秒的重复 DOM 遍历。
- 回填进度不再瞬间跳到 100%：使用后端真实进度，完成阶段停留约 1 秒；完成动画期间始终显示「统计中」和「取消」。
- 移除调试用 `forceWarn`（`tint.json` 字段与客户端开关），正常显示条件回到 `migration.needed`。

### 文档

- README 改为中英双语 + REA 风格：stars / npm downloads / license 徽章、语言切换、导航、四张配图。
- 新增 `Versions/` 版本日志（R/A/B 分级）、`docs/releases/` Release notes、`docs/DETAIL.md` 技术说明和 `docs/Development.md` 发布流程。

### 升级

```bash
dsh plugin --profile <profile> add dsh-usage-bar@latest
```

要求 DSH `>=0.2.0-rc.1`，安装后重启 DSH（仅刷新页面不够）。

### 已知限制

- 自采和回填只覆盖插件启用后的用量与当前对话的历史；不回填其它对话。
- 侧栏着色依赖宿主 DOM 结构，DSH 改版可能失效；颜色没出现时先看项目根的 `debug.log`。
- 顶栏的百分比是「累计计费输入 / `window`」，不是上下文窗口占用率。

<details>
<summary>English</summary>

### Added

- **Self-collected usage**: the host listens to each `assistant/message` event and accumulates usage into `~/.dsh/storages/dsh-usage-bar/usage.json`. Works without `dsh-cost-meter` or `billion-context` for new usage after the plugin is enabled.
- **History backfill**: for an old conversation, the yellow banner offers **统计历史Tokens**. It scans that conversation's log with real backend progress, can be cancelled, and writes the history baseline back to the header (`historyApplied`).
- **Header banner**: moved from the header chip to a centered banner below the conversation tab row. Appears only when stats cover new usage only or history is available; shows real progress and a Cancel button while running, then “完成” for about one second.
- **Sidebar tinting**: session titles are colored by cumulative input ratio (green/yellow/red), with thresholds and colors from `tint.json` (`warn`, `danger`, `warnColor`, `dangerColor`). A ∅ button at the start of each row marks a conversation as disabled — display only, the conversation is not deleted.
- **Configurable `window`**: the header percentage, the 400M/500M warning points and sidebar tinting all use `tint.json`'s `window` (default 500M), applied within about 5 seconds.
- **README illustrations**: four diagrams drawn after the real UI — header states, disabled sidebar row, backfill progress, and the `/handoff` command menu.

### Fixed

- Package name unified as `dsh-usage-bar` (was `dsh-context-meter`) across `package.json`, `cordis.patch.yml`, the client `load({ id })` and the README.
- Header and sidebar now share the same `window`; warning points are derived from 80% / 100% of the window instead of hard-coded 400M / 500M.
- `/handoff` no longer references the old workspace `Config/AGENTS.md` and `Config/MEMORY/MEMORY.md`; it points to the global AGENTS, the current directory AGENTS, README and MEMORY if present.
- Narrow headers hide text labels and resize the track; sidebar tinting caches leaf nodes instead of walking the DOM every 2.5 seconds.
- Backfill progress no longer jumps to 100%: real backend progress is shown, with a ~1 second hold at completion; the Cancel button stays visible during the finishing animation.
- Removed the debug-only `forceWarn` (`tint.json` field and client switch); the normal display condition is `migration.needed` again.

### Docs

- README rewritten in English + Chinese with REA-style stars / npm downloads / license badges, language switch, navigation and four diagrams.
- Added `Versions/` logs (R/A/B tiers), `docs/releases/` notes, `docs/DETAIL.md` and `docs/Development.md`.

### Upgrade

```bash
dsh plugin --profile <profile> add dsh-usage-bar@latest
```

Requires DSH `>=0.2.0-rc.1`; restart DSH after installing (a page refresh is not enough).

### Known limitations

- Self-collected usage starts when the plugin is enabled; only the current conversation's log is backfilled.
- Sidebar tinting depends on host DOM structure and may break when DSH changes; check `debug.log` in the project root if colors do not appear.
- The header percentage is cumulative billed input divided by `window`, not context-window occupancy.

</details>
