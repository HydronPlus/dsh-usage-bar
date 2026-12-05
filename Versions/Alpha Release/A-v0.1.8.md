# dsh-usage-bar: A-v0.1.8
Alpha Release-A-v0.1.8

- 版本名称：Alpha Release
- 版本号：A-v0.1.8
- 上一版：A-v0.1.7
- 日期：2026-12-05

## 相较上一版的修改

### 修复

- 回填过程中不再提前显示「完成」：进度条填充期间一直显示「统计中」和「取消」，走到 100% 才显示「完成」。
- 进度条速度更均匀：完成阶段从当前值按固定 25%/秒补满，不再在切换状态后突然加速。

### 文档

- README / 中文 README / DETAIL 补充「填充期间始终显示统计中与取消，到 100% 才显示完成」。
- Versions 索引与 CHANGELOG 记录 A-v0.1.8。

## 验证

- `node --check src/client.js`：通过。
- `node tests/smoke.mjs`：SMOKE PASS（8 个会话；finishProgressAt 固定速度断言；usage-store / backfill / slots 全绿）。
- `node scripts/version.mjs check`：待运行。
- 浏览器目视：未运行（需要重启 DSH 加载新 client bundle）。

## 已知限制

- 完成动画期间点「取消」会立即隐藏进度条，但后台扫描仍需跑完；任务记录只在内存里。
- 仍只覆盖启用后新增的 tokens；历史回填需要手动点击。

## 关联

- commit：e8b5acb
- tag：—（Alpha Release 版本留空）
- Release：—（Alpha Release 版本留空）
