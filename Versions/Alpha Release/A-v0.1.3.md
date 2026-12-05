# dsh-usage-bar: A-v0.1.3
Alpha Release-A-v0.1.3

- 版本名称：Alpha Release
- 版本号：A-v0.1.3
- 上一版：A-v0.1.1
- 日期：2026-12-05

> A-v0.1.2 的「演示进度」改动没有单独落盘成版本；本次把演示替换为真实回填，并一并记录。

## 相较上一版的修改

### 新增

- 警告条文案改为「dsh-usage-bar（估算值）」，明确当前累计是新增量或回填后的估算值。
- 「统计历史Tokens」按钮改为调用真实回填：读取当前对话的会话日志、累加历史 usage、写入自采基线，完成后顶栏显示总 tokens 并让警告消失。
- 回填过程中显示真实进度条和百分比（来自 host 端扫描进度），按钮隐藏，不再提供「取消」。
- 只有自采缺历史、且 cost-meter / billion-context 都没有该会话数据时才显示警告；有外部数据、新会话或已回填过都不弹。

### 修复

- 修复上一版按钮只播放演示进度、不写回填结果的问题。
- 回填失败时恢复「重试」按钮，并用 title 显示错误原因。

### 文档

- README / README_zh / DETAIL 同步警告文案、按钮名称和真实回填行为。

### 内部

- 移除 `demoProgressAt`、演示计时器和「取消」按钮相关逻辑。
- smoke 断言改为新的警告文案与按钮文案。

## 验证

- `node --check src/client.js`：通过。
- `node tests/smoke.mjs`：`SMOKE PASS`（22 会话，账本命中 274.87M，`usage-store fold/persist`、`backfill scan/migration`、槽位断言通过）。
- `node scripts/version.mjs check`：见本轮执行结果。
- 未运行：重启 DSH 后在真实界面点「统计历史Tokens」，确认进度条、完成后警告消失、顶栏数字更新。

## 已知限制

- 回填只扫描当前会话，不回溯其他会话；会话日志超过 200 MB 时提示不支持。
- 回填依赖 host 的 `session/event` 与 `~/.dsh/sessions` 日志，日志缺失时只能提示、无法补算。
- 本版未改动 npm 发布内容，仍是本地 Alpha。

## 关联

- commit：385faba
- tag：—（Alpha Release 版本留空）
- Release：—（Alpha Release 版本留空）
