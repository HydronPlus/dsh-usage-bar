# dsh-usage-bar: A-v0.1.5
Alpha Release-A-v0.1.5

- 版本名称：Alpha Release
- 版本号：A-v0.1.5
- 上一版：A-v0.1.4
- 日期：2026-12-05

## 相较上一版的修改

### 新增

- `tint.json` 新增 `forceWarn` 开关：设为 `true` 时黄色警告条常驻，用于测试和观察样式；客户端每 5 秒拉取一次，重启后仍然有效。默认 `false`，不影响正常用户。
- host 的 `/context-meter/tint` 返回 `forceWarn`，并校验为布尔值。

### 修复

- 修复上一版仅靠 `localStorage` 调试开关、DSH 端口变化后设置失效的问题。

### 文档

- 中英文 FAQ 改为推荐 `tint.json` 的 `forceWarn`；`docs/DETAIL.md` 补充该字段。

### 内部

- `TINT_DEFAULT` 增加 `forceWarn: false`；客户端 `tintConfig` 同步该字段。

## 验证

- `node --check src/index.js`、`node --check src/client.js`：通过。
- `node tests/smoke.mjs`：`SMOKE PASS`。
- 未运行：重启 DSH 后确认 `forceWarn: true` 在 5 秒内让警告常驻、改回 `false` 后恢复条件显示。

## 已知限制

- `forceWarn` 是本地调试开关，不改变生产判定；发布给 npm 的 `tint.example.json` 保持 `false`。

## 关联

- commit：982493a
- tag：—（Alpha Release 版本留空）
- Release：—（Alpha Release 版本留空）
