# 变更记录

本文件记录 dsh-usage-bar（原项目名 ContextMeter）的版本变更。格式参考 Keep a Changelog，版本号遵循语义化版本。完整版本日志（含 R/A/B 分级、每版比对与发布状态）见 [Versions/README.md](Versions/README.md)；发布到 GitHub 的 notes 见 [docs/releases/](docs/releases/)。

## [0.2.0] — 2026-12-05

### 修复

- 回填进度条改为按后端真实扫描进度增长，删除本地平滑与补间动画，不再出现「进度条没走完就换状态」。
- 扫描完成后显示「完成」约 1 秒后警告消失；扫描期间「取消」保持可用。

### 移除

- 删除 `forceWarn` 调试开关与 `localStorage` 常驻逻辑，警告只在真正需要回填时出现。

### 文档

- README、中文 README、DETAIL 同步真实进度与「完成」停留说明；`backfill.png` 按当前文案重画。

## [0.1.8] — 2026-12-05

### 修复

- 回填过程中不再提前显示「完成」：进度条填充期间始终显示「统计中」和「取消」，走到 100% 才显示「完成」。
- 完成阶段改为固定 25%/秒 从当前值补满，与前面慢爬速度一致，不再突然加速。

### 文档

- README、中文 README、DETAIL 补充「填充期间始终显示统计中与取消，到 100% 才显示完成」。

## [0.1.7] — 2026-12-05

### 修复

- 回填完成时不再瞬间跳到 100%：扫描结束后用约 1.5 秒从当前值线性补满，再停留约 1 秒才消失，避免「不到 1 秒就结束」。
- 进度条展示值改用同步 ref 记录，完成动画从真实起点补起，不因 React state 异步更新而跳变。

### 文档

- README、中文 README、DETAIL 的回填说明改为「完成后约 1.5 秒补满、再停留约 1 秒」。

## [0.1.6] — 2026-12-05

### 新增

- 回填进度条旁新增「取消」按钮：点击后停止等待并恢复「统计历史Tokens」，已经开始的 host 扫描在后台继续。

### 修复

- 修复点「统计历史Tokens」后进度条未填充就消失：完成态继续显示 100% 约 1.2 秒，并加本地平滑推进，后端扫描过快时也能看到进度。
- 删除警告文案中的「（估算值）」，改为「dsh-usage-bar」。

## [0.1.5] — 2026-12-05

### 新增

- `tint.json` 新增 `forceWarn` 开关：设为 `true` 时黄色警告条常驻，用于测试样式；客户端 5 秒内生效，重启后仍有效。默认 `false`，不影响正常用户。

### 修复

- 修复上一版仅靠 `localStorage`、DSH 端口变化后调试开关失效的问题。

## [0.1.4] — 2026-12-05

### 新增

- 调试开关：在浏览器 DevTools 执行 `localStorage.setItem('cm-warn', 'always')`，黄色警告会在有外部数据时也常驻显示；`removeItem('cm-warn')` 恢复默认条件显示。
- 中英文 FAQ 补充该开关的用法。

## [0.1.3] — 2026-12-05

### 变更

- 警告条文案改为「dsh-usage-bar（估算值）」，按钮改为「统计历史Tokens」。
- 警告条字体放大到 13px，宽度随内容自适应并允许换行，窄窗口不被裁切。
- 「统计历史Tokens」改为真实回填：扫描当前会话的 zstd 日志、显示真实进度与百分比，完成后警告消失、顶栏显示总量；回填中按钮隐藏，不再提供「取消」。
- 警告只在自采缺历史、且 cost-meter 与 billion-context 都没有该会话数据时显示。

### 修复

- 修复上一版按钮只播放演示进度、不写入回填结果的问题。

### 内部

- 移除 `demoProgressAt`、演示计时器与取消逻辑；smoke 断言改为新的警告与按钮文案。

## [0.1.1] — 2026-12-05

### 变更

- 包名由 `dsh-context-meter` 改为 `dsh-usage-bar`，并同步 `cordis.patch.yml` 的 `name`、`src/client.js` 的 ModuleLoader `id`、`scripts/install-profile.mjs` 的 `NAME`、`tests/smoke.mjs` 的断言。加载器按包名匹配模块工厂，四处必须一致，否则启动横幅报 `web boot: … did not activate`。
- `package.json` 补齐发布元数据：`author`、`repository`、`homepage`、`bugs`、`engines.dsh`，并去掉 `private`。
- `LICENSE` 版权署名改为 `Copyright (c) 2026 HydronPlus`。
- `README.md` 安装章节改写为 npm / GitHub / 本地 link 三种方式。
- 顶栏与侧栏统一以 `tint.json` 的 `window` 为计费上限：顶栏百分比、空态 `-- / 上限`、tooltip 预警点都随它变化，删除客户端写死的 `LIMIT = 500M`。
- 顶栏两个预警点改为 `window` 的 80% / 100%（默认仍是 400M / 500M），文案里的数字自动换算。
- `tint.json` 新增 `warnColor` / `dangerColor`，侧栏与顶栏的黄色、红色共享；host 校验颜色格式并小写化，非法值回落默认。
- 顶栏轨道警示区的位置与颜色改为按 `warn` / `danger` 动态计算，不再写死 60% / 80%。
- 窄屏（≤1100px）隐藏顶栏文字标签，只保留轨道与数字，避免 header 被裁。
- 侧栏着色对行内叶子节点加 `WeakMap` 缓存，减少每 2.5 秒的全量 `querySelectorAll`。
- 顶栏标签统一为「累计计费输入 Tokens」。
- 进度条绿色档（0–40%）的未覆盖部分加上与警示区同角度、同节奏的绿色斜纹；填充条本身保持实心。
- 新增自采用量数据源：host 监听 DSH `session/event` 的 `assistant/message`，把 `usage` 累加到 `~/.dsh/storages/dsh-usage-bar/usage.json`；cost-meter 与 billion-context 都缺失时进度条仍有数据，三源合并取较大值。
- 新增旧对话回填：自采没有历史时，顶栏显示「仅计入新增」警告；点「统计此前」扫描该会话 zstd 日志、把历史用量补进基线并置 `historyApplied`，完成后警告消失、累计值显示总量。新增 `POST/GET /context-meter/backfill` 与 `src/lib/usage-backfill.js`、`src/lib/usage-migration.js`。
- 「仅计入新增」警告从顶栏移到对话区上方居中，位置对齐 DSH 的「会话已归档」提示；本版常驻显示，回填进行中只显示「统计中…」，暂不显示进度条。

### 修复

- `/handoff` 新会话引导不再硬编码旧工作区路径（`cwd/Config/AGENTS.md`、`cwd/Config/MEMORY/MEMORY.md`），改为提示按存在的 AGENTS.md、README.md、MEMORY/MEMORY.md 读取。
- `docs/DETAIL.md` 两处命令/路径修正（`node tests/smoke.mjs`、`./src/lib/ledger-stats.js`）。
- smoke 新增 `/context-meter/tint` 路由断言，以及 client helpers 断言（`clampPct` / `zoneStyle` / `isHexColor` / `buildBootstrapPrompt`）；新增自采存储测试（`foldUsage` 累加、非法值忽略、落盘后重新加载）与回填测试（zstd 帧扫描、进度 100%、`needsBackfill` 新/旧对话三态）。

### 文档

- 中英文 README 同步阈值、颜色、`window` 与 handoff 引导清单的新规则。
- 修正 `README.md` 手动安装里的 node 路径：去掉不存在的 `x64` 层，改为 `resources/runtime/primary-runtime/dependencies/…`。
- 修正 `README.md` 与 `docs/Development.md` 对按钮定位的描述：按钮注册在 `sidebar.workspaces.session.row.action` 槽位，槽位 `order: -100` 使它排在「…」之前；按钮自身的 CSS `order:-1` 只作用于动作区内部。
- 仓库文档按 `C:\Agents Workspace\Shared\Standards\Repo-Docs.md` 重写：根 `README.md` 改为英文并带语言切换，新增 `docs/readme/README_zh.md` 中文完整版，维护者「发布」步骤移入 `docs/Development.md`。
- 更新 `memory/Handoff.md` 中 7-Zip 工具的路径到 `C:\Agents Workspace\Shared\Tools\Unpack\`。

## [0.1.0] — 2026-12-05

首个公开发布版本（npm `dsh-usage-bar` + GitHub `HydronPlus/dsh-usage-bar`）。

### 新增

- 顶栏「累计计费输入Tokens」进度条：读取 cost-meter 账本，billion-context 的 18787 端口可用时按会话合并补充，显示用量、上限与百分比。
- 侧栏会话标题按占用率着色：达到阈值（≥60%）时给标题上色；`debug.log` 记录 `tint` 上报（每个会话首次着色时一条）。
- 会话标记停用：项目目录 `disabled.json` 持久化，行内 `∅` 按钮切换（排在「…」左侧），停用行标题置灰、编号不受影响，重启 DSH 后仍生效。
- `/handoff` 交接指令：生成交接文档，原对话执行后自动进入标记停用状态。
- host 路由：`GET /context-meter/{stats,contexts,disabled,handoff}`、`POST /context-meter/{disabled,tint}`。
- 中文与英文 locale（`locale/zh.json`、`locale/en.json`）。
- 测试：`node tests/smoke.mjs` 覆盖 host 两命令、六条路由的 GET/POST/405/400、账本解析、client 三槽位与标题着色规则。

### 已知限制

- billion-context 未运行（18787 端口不可用）时只退化到 cost-meter 账本，不视为错误。
- 侧栏没有标题槽位，着色依赖 DOM 结构（行容器 class 含 `sessionRow`），宿主改版后这里最先失效。
- 仅当会话占用率 ≥60% 时才着色，低占用会话不会产生 tint 日志。
