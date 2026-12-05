# dsh-usage-bar: A-v0.1.6
Alpha Release-A-v0.1.6

- 版本名称：Alpha Release
- 版本号：A-v0.1.6
- 上一版：A-v0.1.5
- 日期：2026-12-05

## 相较上一版的修改

### 新增

- 回填进度条旁边新增「取消」按钮：点击后立即停止等待并恢复「统计历史Tokens」，已经开始的 host 扫描会在后台继续（只读、耗时短，不写坏数据）。

### 修复

- 修复点「统计历史Tokens」后进度条没有填充就消失的问题：后端扫描太快时 `POST` 直接返回 `done`，旧逻辑只在 `starting`/`running` 时渲染进度条，完成态立即隐藏。现在完成态继续显示 100% 进度条约 1.2 秒，并新增本地进度平滑推进（无真实进度时缓慢爬向 90%），保证进度条可见。
- 修复进度条宽度直接使用后端 `progress` 导致 0→1 跳变、看不到中间过程的问题，改为展示值 `shownProgress`。

### 文档

- 删除警告文案里的「（估算值）」，改为「dsh-usage-bar」；README、中文 README、DETAIL、smoke 同步。
- 补充回填完成后的停留时间与「取消」按钮说明。

### 内部

- `src/client.js` 新增 `advanceShownProgress(current, realPercent)` 纯函数、`shownProgress` state、`progressTimer`；`finishBackfill` 停留时间 600ms → 1200ms；`sessionId` 切换/卸载清理 `progressTimer`。
- `Meter.helpers` 暴露 `advanceShownProgress`，smoke 增加 6 组断言。

## 验证

- `node --check src/client.js`：通过。
- `node tests/smoke.mjs`：`SMOKE PASS`（含 `advanceShownProgress` 断言）。
- `node scripts/version.mjs check`：通过。
- 未运行：重启 DSH 后目视确认进度条从低值涨到 100%、停留约 1.2 秒、取消按钮可点击。

## 已知限制

- 「取消」只停止前端等待，不中断 host 已经开始的扫描；host 对同一 session 的 running job 会复用，再次点击不会重复扫描。
- 进度条为「真实扫描进度 + 本地平滑」的融合值，不是逐字节精确比例。

## 关联

- commit：a30db31
- tag：—（Alpha Release 版本留空）
- Release：—（Alpha Release 版本留空）
