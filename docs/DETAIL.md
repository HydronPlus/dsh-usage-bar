# ContextMeter 技术说明

## 为什么需要 host 半边

两件事浏览器端做不了：

1. billion-context 的统计接口在 `http://127.0.0.1:18787/__bili/stats`，它不返回 `Access-Control-Allow-Origin`，浏览器渲染进程直接 fetch 会被 CORS 拦掉。
2. cost-meter 的账本在 `~/.dsh/storages/cost-meter/ledger.json`，浏览器没有这个路径的读取权限。

所以由 host 进程注册一个同源路由，读文件 + fetch 都在 Node 侧完成。这也是 `dsh-token-usage` 的做法（host 注册 `/token-usage/stats`，浏览器 fetch 同源路径）。

## 三个数据源与合并规则

### cost-meter 账本（主）

`~/.dsh/storages/cost-meter/ledger.json`，结构：

```
{ days: { '2026-11-27': {
    input, cacheRead, calls, sessions: [
      { id: 'session-<uuid>', at, input, output, cacheRead, calls, cost, title }
    ] } } }
```

- `input` 是未命中缓存的输入，`cacheRead` 是命中缓存的输入，两者之和 ≈ 每轮 `prompt_tokens` 累加。
- 一个会话可能跨多天出现，累加 `input`、`cacheRead`、`calls`，`title` 取最后一次非空值。
- 读取后按 `mtime` + 5 秒窗口缓存，避免每 4 秒轮询都解析 1.1MB JSON。

### billion-context（补充）

`/__bili/stats` 的 `sessions[]`，提供 `inputTokens`、`contextTokens`、`contextWindow`、`blocks`、`cacheHitPct` 等实时字段。它的局限是只保留本进程见过的会话，老对话查不到。

### 自采用量（兜底）

`~/.dsh/storages/dsh-usage-bar/usage.json`。host 监听 DSH 的 `session/event`，取 `assistant/message` 的 `data.usage`（`inputTokens` / `cacheReadTokens` / `cacheWriteTokens` / `outputTokens`），按 sessionId 累加；500ms 防抖，原子写（tmp + rename），落盘失败只记 `lastError`，不影响查询。它只统计插件装上之后产生的用量，不回溯历史；`toInputTokens = input + cacheRead`，与账本口径一致。cost-meter 和 billion-context 都不可用时，这一源让进度条仍有数字。旧对话首次被自采到时，stats 返回 `migration.needed`，对话区上方显示「dsh-usage-bar」警告（自采缺历史且没有外部数据时显示，回填中显示真实进度）；点「统计历史Tokens」调用 `POST /context-meter/backfill`，host 扫描该会话日志、把历史累加进基线并置 `historyApplied=true`；扫描中进度条持续填充，填充期间始终显示「统计中」和「取消」（取消只停止等待，后台扫描继续），走到 100% 才显示「完成」；完成阶段按固定 25%/秒从当前值补满，随后警告消失。

### 合并

`mergeSession(ledger, bili, self, selfId)`：

- `inputTokens` / `cachedTokens` / `outputTokens` / `requests` 取三个来源的较大值（每个来源都是下界，取大更接近真实）；
- `contextTokens` / `contextWindow` / `blocks` 优先用 billion-context（账本与自采不提供）；
- 只有自采有记录时，用 `selfId` 兜底 `id`；
- `source` 按实际命中拼成 `self+cost-meter-ledger+billion-context` 这类字符串，界面 tooltip 会显示。

## host 半边（src/index.js + src/lib/*.js）

- `apply(ctx)` 里 `ctx.inject(['webServer'], ...)`，用 `webServer.register({ kind: 'exact', path: '/context-meter/stats', handler })` 注册只读 GET 路由，并用 `ctx.effect` 绑定清理函数。
- 回填：`POST /context-meter/backfill` 按 `sessionId` 建 job 并扫描该会话日志；`GET /context-meter/backfill?jobId=` 返回 `{status, progress, result}`。扫描完成后把历史累加进 `usage-store` 的基线并置 `historyApplied`，job 10 分钟后清理。
- 端口探测：`ZONE_PORT_BASE = 18787`，遍历 18787-18796，命中后缓存 30 秒；数据本身缓存 2.5 秒。
- 返回结构：
  ```json
  {
    "ok": true,
    "sessions": [{ "id": "session-<uuid>", "inputTokens": 0, "...": "..." }],
    "session": { "id": "...", "inputTokens": 0, "requests": 0, "source": "self+cost-meter-ledger+billion-context" },
    "sources": ["self", "cost-meter-ledger", "billion-context"],
    "migration": { "needed": false },
    "ledgerError": null,
    "fetchedAt": 0
  }
  ```
  `session` 是 `?sessionId=` 匹配的那一条；匹配时同时接受裸 uuid 与 `session-` 前缀（两边都归一化去掉前缀再比）。

## client 半边（src/client.js）

- 用 `window.__ModuleLoader__.load({ id, factory })` 注册浏览器插件；React 从浏览器模块表 `require('react')`，不额外打包。
- `apply(ctx)` 里：
  1. `ctx.effect` 注入 `<style data-context-meter>`，返回清理函数；
  2. `ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name, id: 'context-meter', order: 2 }, Meter))`。
- `order: 2` 让条目落在 `cost-meter-statistics`（order 1，显示「费用明细」）之后、`subagent-catalog`（order 10，显示「x 个子智能体」）之前。完整顺序：agent-preset(-10) → agent-terminals(0) → cost-meter-statistics(1) → **context-meter(2)** → subagent-catalog(10) → job-list(20)。
- 组件用 `sessionId`（slot standardProps）请求数据，4 秒轮询，卸载时清定时器。

## 显示规则

一行三段：`累计计费输入 Tokens` + 进度条 + `250M / 500M · 50.0%`（示例为默认 500M 上限）。

| 累计 / window（默认 500M） | 进度条本体与两个数字 |
|---|---|
| 0–30% | 绿 `#3fb950` |
| 30–60% | 白 `#ffffff` |
| 60–80% | 黄 `warnColor`（默认 `#e6a700`） |
| 80–100% | 红 `dangerColor`（默认 `#e5534b`） |
| > 100% | 红，进度条按 100% 填满，数字显示真实值 |

`warn` / `danger` / `window` / `warnColor` / `dangerColor` 都在 `tint.json`，改完 5 秒内生效。轨道为灰色 `rgba(128,128,128,.30)`，上面叠两段斜纹警示区：`warn`–`danger` 用警告色、`danger`–100% 用危险色（`repeating-linear-gradient(45deg, …)`），位置随阈值移动；绿色档（0–`green`，默认 30%）的未覆盖部分也叠同角度、同节奏的绿色斜纹，填充条本身保持实心。

悬停 tooltip 显示：累计 token 精确值、窗口占用与百分比、请求轮次、折叠块数、实际数据源；达到 `window` 的 80% / 100% 时追加 AGENTS 里对应的预警说明（默认 400M / 500M，文案里的数字随 `window` 自动换算）。

## 空态

三种情况分开显示，tooltip 会写明原因：

| 状态 | 触发条件 | tooltip |
|---|---|---|
| `no-session-id` | slot props 里没有 sessionId | 拿不到本会话 id |
| `unavailable` | 两个来源都不可用 | 统计来源不可用 |
| `nodata` | 来源可用，但没有这个会话的记录 | 还没有用量记录（新对话跑完一轮前正常） |

## 预警点位

对齐 `~/.dsh/AGENTS.md` 的「上下文与累计用量」：

- `window` 的 80%（默认 400M）：tooltip 提示「已达 400M 预警点：每轮在回复开头报用量，每再涨 50M 报一次」。
- `window` 的 100%（默认 500M）：tooltip 提示「对话质量可能继续下降，建议把结论写进文件、新开对话续做」。

## 调试

- 离线冒烟（不需要 DSH 在跑）：
  ```
  node tests/smoke.mjs
  ```
  覆盖：路由注册与 GET、POST 405、账本命中合并、client 的 `__ModuleLoader__` 契约与 slot order。
- 数据层单独验证：
  ```
  node --input-type=module -e "import('./src/lib/ledger-stats.js').then(m=>m.fetchLedgerSession('<uuid>')).then(console.log)"
  ```
- 装好后在浏览器控制台可看到 `/context-meter/stats?sessionId=...` 的响应。

## 交接指令（/handoff 与 /handoff-file）

### 为什么分成 host 和 client 两半

- 命令只能在 host 端注册（`ctx.commands.register`），client 端没有 `commands` 服务。
- 但「新建会话、改标题、预填草稿」只有 client 端的 `sessions` / `uiWorkspace` 服务能做，host 端的 `ctx.sessions.create` 创建出的会话不持久化、也跑不了 agent loop。

所以链路是：

```
用户敲 /handoff
  → host 命令 handler 记下 {kind: 'full'} 到内存队列，立刻返回成功文案
  → 浏览器端进度条组件每 1500ms GET /context-meter/handoff?sessionId=…
  → 拿到请求后依次执行：
      1. 在当前会话 prompt 模型：把交接内容写到 <cwd>/Handoff/handoff-<时间戳>.md
      2. 轮询会话 running，等模型写完（最多 5 分钟）
      3. uiWorkspace.startSession(undefined, { prompt: 读取清单 })
      4. 列表 diff 找出新会话 id，binding.session.rename('原名 #N')
```

### 交接文件的位置

`<当前会话 cwd>/Handoff/handoff-YYYYMMDD-HHMMSS.md`。文件名全英文（遵循工作区的命名约定），标题写在文件正文第一行。

### 已知限制

- 必须停留在执行命令的那个会话里，进度条组件才会轮询到请求；切走的话请求留在 host 内存里，回到该会话时会补执行。
- 新会话靠「列表 diff」识别，如果 10 秒内没出现新会话 id，就只停在切过去、不改名这一步。
- 交接文件的目录需要模型自己创建，prompt 里已经要求了。

## 左侧栏标题着色

### 为什么要碰 DOM

`sidebar` 及其子树（`sidebar.workspaces`、`sidebar.session.row.leading` 等）里没有渲染「会话标题」的槽位，只有行首/行尾的装饰位。所以标题颜色只能在 DOM 层改。

### 着色口径：累计计费输入，不是窗口占用

最初按「上下文窗口占用率」实现，实测 264 个会话里最高只到 49.5%——DSH 的 1M 窗口远大于实际使用量，60% 阈值永远触发不了。所以改成和顶部进度条同一口径：

**累计计费输入 / window（默认 500M）**，其中累计计费输入 = 该会话历次请求的输入 token 总和。

数据取三条路，取较大值：

1. **cost-meter 账本** `~/.dsh/storages/cost-meter/ledger.json`：`days[].sessions[]` 里每天记一行，累加 `input + cacheRead`。覆盖全部历史会话（266 个），不依赖 billion-context 是否见过。
2. **billion-context 实时统计** `/__bili/stats` 的 `inputTokens`：只覆盖本进程见过的会话，做补充。
3. **插件自采** `~/.dsh/storages/dsh-usage-bar/usage.json`：监听 `assistant/message` 的 `data.usage` 累加，只统计装上之后的用量；前两条都不可用时仍能让侧栏着色工作。旧对话可在对话区上方点「统计历史Tokens」补算历史。

阈值和颜色在 `tint.json`（`warn` / `danger` / `window` / `warnColor` / `dangerColor`），host 每次请求都重新读文件并校验颜色格式，浏览器端每 5 秒拉一次，所以改文件即可热调；`window` 同时驱动顶栏百分比、预警点和侧栏标题着色。旧对话点「统计历史Tokens」后进度条按后端真实扫描进度增长，完成后显示「完成」约 1 秒后警告条自动消失；扫描期间可点「取消」停止等待（后台扫描继续）。

### 探测链路

```
sidebar.session.row.leading 注册 <span style="display:none">
  → useRef 拿到这个 span
  → 向上最多 8 层找 class 含 sessionRow 的行容器
  → 取行内所有叶子文本元素（跳过 "5天" 这类相对时间）
  → style.setProperty('color', 颜色, 'important')
  → 占用率 < warn 阈值时恢复原 color
```

行容器是 `DIV.<hash>_sessionRow`，来自 `debug.log` 里一条 `row-probe` 记录（chain 的第 3 层，kids=4）。

早期版本按 title 文本匹配行容器，但账本里的标题可能是简化形式（例如 `"mod1"` 而不是 `"Duckov Coop mod #1"`），匹配会失败，所以改成按 class 定位、title 只做兜底。

### sessionId 的三重来源

1. 槽位 props 上的 `sessionId`（宿主若透传）
2. 祖先 DOM 上 React fiber 的 `__reactProps$*` 里的 `sessionId`
3. 行文本去 `/context-meter/stats` 的全量标题里做最长匹配

第 3 条兜底意味着：只要 stats 里有这个会话的标题，就能上色。

### 调试

`POST /context-meter/debug` 把 JSON 追加到项目根的 `debug.log`。组件首次挂载时上报一次 `{kind:'row-probe', sid, propKeys, chain}`，`chain` 是从探针向上的 10 层祖先（tag / class / 子元素数 / 文本前 48 字）。

每个会话第一次着色时还会写一条 `{kind:'tint', sid, title, used, window, pct, warn, danger, result}`：`result` 为 null 表示没找到行容器，`result.cleared` 表示低于阈值保持原色，否则 `result.hits` 是命中的元素数量。排查「为什么不变色」时看这一条就够。

### 已知限制

- 纯 DOM hack：宿主调整侧栏结构、或标题不再由独立文本元素承载时会失效。
- 反应延迟：最多滞后 2.5 秒（行轮询）+ 6 秒（全量刷新）。
- 行被 React 复用后旧颜色会先残留一帧，下一次 tick 纠正。

## 会话行「标记停用」按钮

### 槽位

按钮注册在 `sidebar.workspaces.session.row.action`（parent 是 `sidebar.workspaces`，purpose 为 "The hover buttons at the end of one Session row, in ascending order, after the ... menu trigger"）。

也就是说这个槽位的按钮**默认排在「…」之后**。为了把它放到「…」左侧，注册时给 `order: -100`，按钮自身再加 `order: -1`，靠 flex 排序抢到最前。如果宿主将来把「…」和这个槽位分到不同容器，`order` 就会失效，需要重新定位。

### 状态存哪

`disabled.json`（项目根）：

```json
{ "ids": { "<去掉 session- 前缀的 uuid>": { "at": 1730000000000, "by": "user" } } }
```

`by` 是 `user`（手动点按钮）或 `handoff`（`/handoff` 自动标记）。

路由 `GET /context-meter/disabled` 返回 `{ok, ids: string[]}`；`POST` 收 `{id, disabled}` 切换单个会话。浏览器端每 5 秒同步一次，按钮点击后也立即回读做一次对齐。

放在 host 端而不是 localStorage，是因为 `/handoff` 的 handler 在 host 侧执行，需要在同一处写标记。

### 编号为什么能完全不受影响

需求是「正文压暗并划删除线，结尾的 `#N` 编号原色、不压暗、不划线」。正文和编号原本在**同一个文本节点**里，一个节点只有一套样式，直接处理做不到。

做法：停用期间把标题临时拆成两个 span——`.__cm-body`（正文）和 `.__cm-idx`（编号），分别设样式：正文设色 + 压暗 + `line-through`，编号只设色。

取消停用时 `unsplitTitles()` 把父元素的 `textContent` 重新赋值一遍，两个 span 合回一个文本节点。

安全性靠两点兜底：每轮 `paintRow` 开头先 `unsplitTitles(target)` 再重画（React 重建标题后下次 tick 自动重新拆）；整段包在 `try/catch` 里，拆失败就退回「整元素处理」，不会抛到宿主。

### 与颜色着色的关系

停用状态优先：`paintRow` 每轮先合并被拆的标题、清掉颜色和删除线，再判断——停用就把正文按 62% 系数压暗并加删除线（原本到阈值仍保留黄/红），否则按累计输入百分比上色。两个状态共存时不会叠加出奇怪结果。

压暗是 `color` 乘系数（`darkenRgb`），不是 `filter`：一是不用 `filter` 才能让编号那一截完全不压暗，二是 `filter` 会把未到阈值的原色也一起改掉。

### 按钮图标

用内联 SVG 画的「禁止」符号（`<circle>` + 斜线），15×15 px，比字符 `∅`（U+2205）大且线条更粗，和「…」图标同一套视觉语言。

### 已知限制

- 停用期间会临时改动标题的 DOM 结构（拆成两个 span），每轮 tick 会合并回去再重拆；若宿主将来改变标题结构导致拆分失效，会退回整元素压暗 + 划线。
- `order: -1` 依赖「…」与本槽位在同一个 flex 容器内。
