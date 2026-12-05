# dsh-usage-bar: B-v0.2.0
Beta Release-B-v0.2.0

- 版本名称：Beta Release
- 版本号：B-v0.2.0
- 上一版：A-v0.1.8
- 日期：2026-12-05

## 相较上一版的修改

### 新增

- 版本分级从 Alpha 转入 Beta：移除仅供测试的常驻警告开关，按正常用户路径发布。

### 修复

- 回填进度条改为按后端真实扫描进度增长，不再使用本地平滑/补间动画。
- 扫描完成后显示「完成」，「完成」停留约 1 秒后警告条自动消失。
- 扫描期间仍可点「取消」停止等待；取消只停止前端等待，后台扫描继续。

### 文档

- README、中文 README、DETAIL 删去 `forceWarn` / `localStorage` 调试说明，改为描述正常触发条件与「完成」停留时间。
- README 配图 `docs/assets/backfill.png` 按当前警告条与按钮文案重画。

### 内部

- 删除 `warnAlways()`、`tintConfig.forceWarn`、`shownProgress` / `shownRef` / `finishProgressAt` / `advanceShownProgress` 等调试与平滑代码。
- `tint.json` 不再有 `forceWarn` 字段；host 的 `TINT_DEFAULT` 同步移除。
- smoke 删除平滑/补间断言，保留真实进度的百分比断言。

## 验证

- `node --check src/client.js`：通过。
- `node --check src/index.js`：通过。
- `node tests/smoke.mjs`：`SMOKE PASS`（11 个会话、账本 274.87M、usage-store / backfill / slots 全绿）。
- `node scripts/version.mjs check`：通过。
- 未运行：重启 DSH 后的 GUI 目视验证；扫描极快时进度条仍可能一闪而过（取决于日志大小）。

## 已知限制

- 真实加载需要在重启 DSH 后确认；本版不包含发布流程。
- 「取消」只停止前端等待，不会中止 host 已开始的扫描任务。
- 历史回填只扫描当前会话，不回溯其它会话；超过 200MB 的日志会提示不支持。

## 关联

- commit：eb6e549
- tag：v0.2.0（本地 tag，未 push）
- Release：待发布
