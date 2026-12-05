# dsh-usage-bar: A-v0.1.4
Alpha Release-A-v0.1.4

- 版本名称：Alpha Release
- 版本号：A-v0.1.4
- 上一版：A-v0.1.3
- 日期：2026-12-05

## 相较上一版的修改

### 新增

- 增加调试开关：在浏览器 DevTools 执行 `localStorage.setItem('cm-warn', 'always')`，黄色警告会在有外部数据时也常驻显示，方便观察样式；`localStorage.removeItem('cm-warn')` 恢复默认的条件显示。
- 中英文 FAQ 补充该开关的用法。

### 内部

- 新增 `warnAlways()`，读取 `localStorage` 或 `window.__CM_WARN_ALWAYS__`，异常时静默返回 false。
- `showWarn` 改为 `warnAlways() || migration.needed`，生产判定不变。

## 验证

- `node --check src/client.js`：通过。
- `node tests/smoke.mjs`：`SMOKE PASS`。
- 未运行：重启 DSH 后在 DevTools 设置开关，确认警告常驻与恢复。

## 已知限制

- 开关只影响当前浏览器，不写入配置文件，也不改变其他用户的行为。

## 关联

- commit：e738506
- tag：—（Alpha Release 版本留空）
- Release：—（Alpha Release 版本留空）
