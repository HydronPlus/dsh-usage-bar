# dsh-usage-bar: B-v0.2.0

**Beta Release · 2026-12-05**

From v0.1.0 to B-v0.2.0: the bar works without the optional data-source plugins, can backfill an old conversation, and shares one configurable ceiling with the sidebar.

## English

<details open>
<summary>English</summary>

### Addition

- **Self-collected usage** — the host listens to each `assistant/message` event and accumulates usage into `~/.dsh/storages/dsh-usage-bar/usage.json`. The bar keeps working without `dsh-cost-meter` or `billion-context`.
- **History backfill** — for a conversation that predates the plugin, the banner's **统计历史Tokens** button scans that session's log and folds its history into the baseline. Progress is real, the scan can be cancelled, and the same conversation is not asked again.
- **Centered banner** — the old-header warning moved to a centered banner below the conversation tabs. It appears only when there is history to backfill or stats cover new usage only.
- **Configurable `window`** — the header percentage, the warning points (80% / 100% of `window`) and sidebar tinting all use `tint.json`'s `window` (default 500M).
- **Sidebar tint colors** — `warnColor` / `dangerColor` are shared by the header and the sidebar; the ∅ button still marks a conversation as disabled (display only).

### Changed

- Package renamed to `dsh-usage-bar` (was `dsh-context-meter`) and published with complete npm metadata.
- Header and sidebar now use the same `window`; warning points are derived from it instead of hard-coded 400M / 500M.
- Narrow headers (≤1100px) hide the text label and shrink the track instead of clipping.

### Fixed

- Backfill progress follows the real backend scan; the banner keeps showing **统计中** and **取消** while filling, switches to **完成** only at 100%, then disappears after about one second.
- `/handoff` no longer points at the old workspace `cwd/Config/AGENTS.md` and `cwd/Config/MEMORY/MEMORY.md` paths.

### Upgrade

```bash
dsh plugin --profile <profile> add dsh-usage-bar@0.2.0
```

Requires DSH `>=0.2.0-rc.1`; restart DSH after installing (a page refresh is not enough).

### Known limitations

- Self-collected usage starts when the plugin is enabled; backfill scans only the current conversation.
- Sidebar tinting depends on the host DOM and may break when DSH changes.
- The header percentage is cumulative billed input divided by `window`, not context-window occupancy.

</details>

## 简体中文

<details>
<summary>简体中文</summary>

### 新增

- **自采用量**：host 监听 `assistant/message`，把每条回复的 usage 写入 `~/.dsh/storages/dsh-usage-bar/usage.json`；不装 `dsh-cost-meter` 或 `billion-context` 也能统计插件启用后的新用量。
- **历史回填**：旧对话的提示条提供「统计历史Tokens」，扫描该会话日志并把历史用量补进基线。进度按后端真实值显示，可取消，同一条对话不再重复提示。
- **提示条位置**：从顶栏移到对话 tab 行下方居中，只在该回填或仅统计新增时出现。
- **`window` 可配置**：顶栏百分比、预警点（`window` 的 80% / 100%）和侧栏着色统一使用 `tint.json` 的 `window`（默认 500M）。
- **侧栏颜色**：`warnColor` / `dangerColor` 由顶栏与侧栏共享；行首 ∅ 按钮仍用于标记停用（只影响显示）。

### 变更

- 包名统一为 `dsh-usage-bar`（原 `dsh-context-meter`），补齐 npm 发布元数据。
- 顶栏与侧栏使用同一个 `window`，预警点不再写死 400M / 500M。
- 窄屏（≤1100px）隐藏顶栏文字标签、缩短轨道，避免 header 被裁。

### 修复

- 回填进度按后端真实扫描增长；填充期间显示「统计中」和「取消」，到 100% 才显示「完成」，再停留约 1 秒后消失。
- `/handoff` 不再引用旧工作区的 `cwd/Config/AGENTS.md`、`cwd/Config/MEMORY/MEMORY.md`。

### 升级

```bash
dsh plugin --profile <profile> add dsh-usage-bar@0.2.0
```

要求 DSH `>=0.2.0-rc.1`，安装后重启 DSH（刷新页面不够）。

### 已知限制

- 自采从插件启用时开始；回填只扫当前会话。
- 侧栏着色依赖宿主 DOM，DSH 改版可能失效。
- 顶栏百分比是「累计计费输入 / `window`」，不是上下文窗口占用率。

</details>
