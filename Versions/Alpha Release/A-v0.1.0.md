# dsh-usage-bar: A-v0.1.0
Alpha Release-v0.1.0

- 版本名称：Alpha Release
- 版本号：A-v0.1.0
- 上一版：无（规范起点；0.1.0 已由 Official Release 发布，本条为同号开发起点）
- 日期：2026-12-05

## 相较上一版的修改

### 新增

- 从当前代码状态开始记录版本日志；不追溯 0.1.0 之前的历史，旧变更见 `CHANGELOG.md` 的 0.1.0 条目。
- 新增 `Versions/` 目录与 `scripts/version.mjs`，用 `Versions/README.md` 做索引。

### 修复

- 无。

### 文档

- 新增版本管理规范与项目内版本日志模板。

### 内部

- `package.json.version` 从 0.1.1 调整为 0.1.0，与日志保持同一版本号；这是规范化起点，不是重新发布 0.1.0 npm 包。

## 验证

- `node scripts/version.mjs check`：通过。
- `node --check src/index.js`：通过。
- `node --check src/client.js`：通过。
- `node tests/smoke.mjs`：SMOKE PASS。
- 未运行：重启 DSH 后的目视验证。

## 已知限制

- 自采用量只统计插件启用后新产生的事件；旧对话通过顶栏「统计此前」按需回填。
- 侧栏标题着色依赖 cost-meter / billion-context 的会话数据，两者都没有时不显示会话行。

## 关联

- commit：`385875a`（功能提交）
- tag：—（Alpha Release 版本不打 tag）
- Release：—（Alpha Release 版本不发 Release）
