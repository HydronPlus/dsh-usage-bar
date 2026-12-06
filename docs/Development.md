# 开发笔记

给改这个插件的自己看：结构、调试通道、常见故障。

## 目录约定

```
src/          插件代码（host 入口 index.js、client 入口 client.js、lib/ 数据层）
tests/        离线冒烟测试
scripts/      开发、安装与版本日志工具
docs/         设计文档与本文件
C:\Agents Workspace\Version-logs\  版本日志（A/B/R，跨项目共享私有仓库 HydronPlus/Version-logs 的 Dev/Dsh-Plugin-Create/Projects/dsh-usage-bar/，项目内不保留 Versions/、不进主仓库 / npm）
Pre-release/  B 版本冻结快照（不进 git）
Release/      R 版本冻结快照（不进 git）
memory/       本机私有笔记（不进 git）
resource/     本机备份（不进 git）
```

运行时数据写在**项目根**，不进仓库：

| 文件 | 谁写 | 内容 |
|---|---|---|
| `debug.log` | host（`POST /context-meter/debug`） | 浏览器端上报的 DOM 探测与着色结果 |
| `disabled.json` | host | 「标记停用」状态 |
| `tint.json` | 人手动改 | 着色阈值与颜色（`warn` / `danger` / `window` / `warnColor` / `dangerColor`），5 秒生效 |

`tint.example.json` 是入库的模板，真实 `tint.json` 被 gitignore。

## 离线冒烟

```bash
node tests/smoke.mjs
```

它不启动 DSH，而是伪造 `ctx`（`inject` / `effect` / `webServer.register` / `commands.register`）和 `window.__ModuleLoader__`，把所有注册项抓下来做断言：

- host 侧：注册了哪些路由、命令，stats 路由的 GET/POST 行为，账本能读出多少
- client 侧：注册了哪些槽位、order 是多少、`nextTitle` 的六组用例

改动任何注册逻辑后先跑它——比重启 DSH 快得多。

## 调试通道

浏览器端拿不到 devtools 时，用 `POST /context-meter/debug` 把信息写到 `debug.log`：

```js
sendDebug({ kind: 'tint', sid, title, used, window, pct, warn, danger, result })
```

目前有两类记录：

- `kind: 'row-probe'`：侧栏行槽位第一次挂载时，上报 props 的 key 列表和向上 10 层的 DOM 链（用来确认行容器 class、props 里有没有 sessionId）
- `kind: 'tint'`：每个会话第一次着色时上报取值与命中元素数

排查流程：先看 `debug.log` 有没有 `tint` 记录 → 有记录但没变色说明找到了行但没找到标题叶子元素 → 没有记录说明 tick 没跑或 sid 没解析出来。

## 几处容易踩的地方

- **profile 的 package.json 不能带 BOM**，否则 DSH 进入恢复模式。Node 写文件用 `'utf8'`，PowerShell 的 `Out-File` 会加 BOM。
- **槽位 order 决定顺序**，但只在同一容器内有效。按钮注册的槽位 `order: -100` 使其排在「…」左侧；按钮自身的 CSS `order:-1`（`src/client.js:54`）只在动作区内部起作用，二者别混。
- **侧栏没有标题槽位**，着色只能操作 DOM。行容器 class 含 `sessionRow`，用 `closest` 定位；宿主改版后这里最先失效。
- **停用状态的标题拆分**会临时改 DOM，每轮 tick 先合并再重拆，属于自愈式 hack。
- **billion-context 的 18787 端口**只在它运行时可用；读不到就退化为只用 cost-meter 账本，不要当成致命错误。

## 验证清单

改完后至少跑：

1. `node --check src/index.js`、`node --check src/client.js`
2. `node tests/smoke.mjs` 输出 `SMOKE PASS`
3. 重启 DSH，确认顶栏进度条有数字、侧栏颜色出现、`/` 菜单里有两条命令

只跑前两步不算验证完成——渲染层是 DOM hack，必须实际加载看过。

## 插件开发约定

以下几条对改这个插件的所有代码都生效（含其它 agent）：

- **单一职责**：host 只做路由与数据聚合，client 只做渲染与交互；跨会话状态放模块级仓库，别塞进组件 props 链。
- **客户端状态**：`handoffUiBySession` 这类模块级 Map 的值必须带 `updatedAt`；`success`/`failure` 是终态，组件卸载或超过 10 秒必须清理，否则切回会话会重新渲染（A-v0.3.4 修的就是这个）。
- **确认型命令**：`/handoff`、`/handoff-file` 先在客户端弹确认，用户确认后 host 才改计划/权限/停用标记；取消时必须把权限与计划档位都恢复（客户端走 `/context-meter/handoff-permission`、`/context-meter/handoff-plan` 通用路由，旧宿主也认）。
- **路由**：统一 `/context-meter/handoff-*`；新增路由要同步 `HANDOFF_ROUTES`（`bootLog` 用它记录启动清单）。
- **DOM 选择器**：宿主 class 带 hash 后缀，一律用 `[class*="..."]` 匹配；找不到就降级，不要抛错。
- **失败可见**：交接失败必须落到 `debug.log`（`reportHandoffFailure`）并在弹窗里显示原因，不允许静默吞掉。
- **UI 一致性**：配置卡、徽章等界面优先用 DSH 原生组件（`@deepseek-ai/dsh-client-ui-primitives` 的 `Button` / `Switch` / `SegmentedControl` / `Input`），并在 `package.json` 的 `dsh.client.external` 声明；DSH 没有的控件（如 `Slider`）再手绘，颜色、间距、圆角沿用宿主主题变量，不自造外观。静态图/设计稿优先 HTML/CSS 绘制后导出 PNG/JPG，手绘放最后。规范见 `C:\Agents Workspace\Shared\Standards\UI-Design.md`。
- **每次改完**：`node --check src/index.js`、`node --check src/client.js`、`node tests/smoke.mjs`、`node scripts/version.mjs check`、`npm pack --dry-run`，再重启 DSH 实测一次。

## 版本与发布约定

- 修改仓库时，如果开工前已经说明版本、之后没有再次说明版本，默认在 A（本地迭代版本）上把 Z 位 +1：这次 A-0.2.2 改完是 A-0.2.3，以此类推；A 只是本地版本，不发布。
- 每次版本更新后，自动同步版本日志（Version-logs 对应目录，本地克隆在 `C:\Agents Workspace\Version-logs`），不需要用户再提醒。
- 上传到 GitHub 发布页的文档（README、VersionHistory、`docs/releases/*`、Release 正文等），除「版本历史」和「发布说明」外不要改；确认必须改时，先说明改什么、影响哪里，写进计划、经用户批准后再改。
- 没有特殊说明时，用户说「发布到 GitHub」也同时发布 npm（B/R 版本；A 不发）。
- 每次回复的最后一个部分，单独用「程序版本」作为标题，写当前 `package.json.version`（含 A/B/R 档位）以及版本日志是否已同步（同步了写同步到哪个日志，没同步写原因）。

## 发布

版本分级（A/B/R）、版本日志、`Pre-release/`/`Release/` 快照与 Release notes，按 `C:\Agents Workspace\Shared\Standards\Versioning.md` 执行。

发布前检查：

1. `package.json` 的 `name`、`cordis.patch.yml` 的 `name`、`src/client.js` 里 `__ModuleLoader__.load({ id })` 三处必须是同一个字符串 `dsh-usage-bar`。加载器按**包名**匹配模块工厂，三者不一致时会二次拉取同一个 bundle 并抛 `duplicate factory registration`，表现为启动横幅 `web boot: … did not activate`。
2. `node scripts/version.mjs check` 通过：`package.json.version` 与最新 Version-logs 日志一致，索引完整。
3. `npm pack --dry-run` 核对包内容（`files` 白名单，不含 `memory/`、`resource/`、`node_modules/`、`Pre-release/`、`Release/`）。
4. `node tests/smoke.mjs` 全绿。

发布（只有 Beta Release / Official Release 发布）：

1. 写版本日志：`node scripts/version.mjs new B 0.2.0`（或 `R 1.0.0`），填「相较上一版的修改」和版本名称；命令里的 `B` / `R` 是脚本参数简称，日志目录用全称（Version-logs 的 `Beta Release/`），标题两行（`dsh-usage-bar: B-v0.2.0` + 版本名称 `-B-v0.2.0`）。
2. 改 `package.json.version` 为纯 `X.Y.Z`，commit。
3. 打 tag、推送：`git tag B-v0.2.0`（B 用 `B-`、R 用 `R-` 前缀，version 号本身仍是 `0.2.0`）、`git push origin main B-v0.2.0`；版本日志在 `C:\Agents Workspace\Version-logs` 内 commit 并 push 到 `Version-logs` 仓库的 `Dev/Dsh-Plugin-Create/Projects/dsh-usage-bar/` 目录。
4. 冻结快照到 `Pre-release/B-v0.2.0/{source,dist}` 或 `Release/R-v1.0.0/{source,dist}`；`source` 用 `git archive`，`dist` 用 `npm pack` 的 tgz。
5. GitHub Release 名称单行：`dsh-usage-bar: B-v0.2.0`（勾 Pre-release）或 `dsh-usage-bar: R-v1.0.0`（勾 Latest）；正文首行 `# Beta Release-v0.2.0 · YYYY.M.D`（日期点分隔、月日不补零），不再单独写日期行；notes 从 `docs/releases/_template.md` 生成：**英文用 `<details open>` 默认展开放最前，简体中文用 `<details>` 折叠**；Official Release 额外加「Highlights / 亮点」，英文小节名用 `Addition`。改过的 notes 用 `gh release edit <tag> --notes-file docs/releases/<tag>.md` 更新，不重发 npm、不移动 tag。GitHub 自动附 Source code 两个文件，无需手动上传。
6. 需要 npm 时发布：`npm publish --registry=https://registry.npmjs.org`；A 不发 npm。
7. 发布后实测 `npm view dsh-usage-bar version` 与 `npm pack --dry-run` 的文件清单，不要只看命令行回执。

npm 发布必须走官方源，npmmirror 等镜像只能读不能发。

本地迭代版本只在 `C:\Agents Workspace\Version-logs` 内记录、把 `package.json.version` 同步为日志版本、本地 commit（不 push），不打 tag、不发 Release、不 publish。
