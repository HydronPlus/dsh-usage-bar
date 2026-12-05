# dsh-usage-bar: A-v0.1.7
Alpha Release-A-v0.1.7

- 版本名称：Alpha Release
- 版本号：A-v0.1.7
- 上一版：A-v0.1.6
- 日期：2026-12-05

## 相较上一版的修改

### 修复

- 回填完成时不再瞬间把进度条拉到 100%：扫描结束后用约 1.5 秒从当前展示值线性补满，再停留约 1 秒才消失，用户能看清填充过程。
- 进度条展示值改用同步 ref（`shownRef`）记录，完成动画从真实起点补起，不会因为 React state 异步更新而跳变。

### 文档

- README、中文 README、DETAIL 的回填说明改为「完成后约 1.5 秒补满、再停留约 1 秒」。

### 内部

- 新增 `finishProgressAt(from, elapsedMs, durationMs)` 纯函数与 `hideTimer` 清理；smoke 增加 6 组完成动画断言。

## 验证

- `node --check src/client.js`：通过。
- `node tests/smoke.mjs`：SMOKE PASS（含 `finishProgressAt` 断言）。
- `node scripts/version.mjs check`：通过。
- 浏览器端动画：未运行（需重启 DSH 后手动点击按钮观察）。

## 已知限制

- 完成动画时长是前端固定值，不随实际扫描耗时动态调整；扫描超过 1.5 秒时仍按真实进度显示。

## 关联

- commit：4d3600d
- tag：—（Alpha Release 版本留空）
- Release：—（Alpha Release 版本留空）
