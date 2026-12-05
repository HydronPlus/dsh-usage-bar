# dsh-usage-bar: A-v0.1.1
Alpha Release-A-v0.1.1

- 版本名称：Alpha Release
- 版本号：A-v0.1.1
- 上一版：A-v0.1.0
- 日期：2026-12-05

## 相较上一版的修改

### 新增

- 「仅计入新增」警告从顶栏移到对话区上方居中，位置对齐 DSH 的「会话已归档」提示；本版常驻显示，方便确认位置和样式。
- 警告条在视口宽度变化时重新测量位置，保持在会话 tab 行下方。

### 修复

- 警告条不再依赖 `migration.needed`，只要当前会话有 id 就显示，避免旧对话首次启用时顶栏没有提示。
- 本版先不显示回填进度条，回填进行中只显示「统计中…」，把位置调整和进度 UI 拆成两次改动。

### 文档

- README、中文 README、DETAIL 同步警告条的新位置和「本版常驻、暂不含进度条」。
- README 增加 `hero.png` / `sidebar.png` / `backfill.png` 三张示意图（`scripts/render-readme-assets.py` 生成），中英文 README 都能看到。

### 内部

- 客户端改用 `ReactDOM.createPortal` 把警告挂到 `document.body`，避免被顶栏或对话区裁剪；新增 `bannerTop()` 纯函数与每秒重测逻辑。

## 验证

- `node --check src/client.js` 通过。
- `node tests/smoke.mjs` 输出 `SMOKE PASS`，新增 `bannerTop(0)=48`、`bannerTop(52)=62`、`bannerTop(undefined)=48` 断言。
- 未运行：重启 DSH 后的浏览器内目视验证（需要重启宿主，按约定由用户执行）。

## 已知限制

- 警告条位置靠 `[role="tablist"]` 的 `getBoundingClientRect()` 测量，DSH 若改 tab 行结构会回落到 48px。
- 回填按钮仍会发起回填，但本版隐藏了进度条；回填进行中只显示「统计中…」。

## 关联

- commit：bf9ef3d
- tag：—（Alpha Release 版本留空）
- Release：—（Alpha Release 版本留空）
