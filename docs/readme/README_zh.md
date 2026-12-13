<div align="center">

<img src="../../docs/assets/logo.svg" alt="dsh-usage-bar logo" width="125">

# dsh-usage-bar

### 在 DSH 会话头部显示累计计费输入 token 的常驻进度条。

**在上下文用完之前，先知道它快用完了。**

[![GitHub stars](https://img.shields.io/github/stars/HydronPlus/dsh-usage-bar?style=flat-square&label=stars)](https://github.com/HydronPlus/dsh-usage-bar/stargazers)
[![npm downloads](https://img.shields.io/npm/dm/dsh-usage-bar?style=flat-square&label=npm%20downloads)](https://www.npmjs.com/package/dsh-usage-bar)
[![license](https://img.shields.io/badge/license-MIT-f4c430?style=flat-square)](../../LICENSE)

[English](../../README.md) · **简体中文**

[快速开始](#快速开始) · [功能特性](#功能特性) · [文档](#文档) · [发布记录](https://github.com/HydronPlus/dsh-usage-bar/releases) · [常见问题](#常见问题)

</div>

> [!IMPORTANT]
> 只从 [npm 包页](https://www.npmjs.com/package/dsh-usage-bar) 或本仓库安装。README 被复制不代表下载来源是官方。

---

## 简介

在 DSH 会话头部那一行（`Create #1` / `标准模式` / `费用明细` 同一行）显示一条常驻进度条，排在「费用明细」之后、「x 个子智能体」之前，显示累计输入、配置的上限和比例。

<img src="../assets/quickstart-actual.png" alt="实际 DSH 会话头部中的进度条" width="100%">

<sub>实际截图，进度条位于「费用明细」右侧。</sub>

进度条本体颜色按比例变化：0–`green` 绿（默认 30%）、`green` 到 `warn` 白、从 `warn` 阈值起黄、从 `danger` 阈值起红（默认 60% / 80%），两个数字同色。轨道上的黄、红斜纹警示区也跟随 `warn` / `danger` 阈值移动；达到 `tint.json` 里配置的 `window`（默认 500M）后进度条按 100% 填满并保持红色。绿色档里尚未被填充条覆盖的部分显示绿色斜纹，填充条本身保持实心。

它统计的是**累计计费输入**——这个会话到目前一共发送过多少输入 token，含每轮重发的系统提示、工具 schema、全部历史，**不是**上下文窗口占用率。

| 指标 | 来源 |
| --- | --- |
| 累计计费输入 `inputTokens` | 主：cost-meter 账本 `ledger.json` 的 `input + cacheRead` 跨天求和；补 1：billion-context `sessions[].inputTokens`；补 2：插件自采用量 |
| 上下文窗口占用 `contextTokens / contextWindow` | billion-context `/__bili/stats` |
| 轮次 `requests`、折叠块 `blocks` | 可用来源取较大值 |

每个来源都只是下界：billion-context 只记得本进程见过的会话，cost-meter 账本有长度上限，自采只统计插件装上之后的用量。所以合并时取较大值，并保留 `source` 字段说明实际用了谁。cost-meter 和 billion-context 都没装时，插件仍会从 DSH 的 `assistant/message` 事件把新用量记到 `~/.dsh/storages/dsh-usage-bar/usage.json`，进度条可以独立工作（从空开始，只算新对话）。旧对话首次被自采到时，对话区上方会出现「dsh-usage-bar」提示；点「统计历史Tokens」会扫描该会话日志、把历史用量补进基线，完成后提示消失、累计值显示为真实总量。回填只扫当前会话，不回溯全部会话。

本项目原名 ContextMeter，对外发布名 `dsh-usage-bar`。

## 支持的语言

- 简体中文（zh-CN）——界面文案

界面文案目前只有简体中文；README 提供简体中文与英文两份。

## 效果展示

<img src="../assets/hero.png" alt="顶栏进度条四态：绿 25%、白 50%、黄 70%、红 92%" width="100%">

<sub>示意图，效果图，请以实际为准。</sub>

顶栏进度条随累计计费输入比例变色：低于 `green`（默认 30%）绿、`green` 到 `warn` 白、从 `warn` 起黄、从 `danger` 起红。轨道上的斜纹警示区跟随阈值移动，绿色档（0–`green`）未覆盖部分显示绿色斜纹。

<img src="../assets/sidebar.png" alt="侧栏会话行：未停用与已停用两种状态，右侧为 ∅ 停用按钮" width="100%">

<sub>示意图，效果图，请以实际为准。</sub>

侧栏会话行右侧的 ∅ 按钮切换停用；停用后标题变灰并加删除线，其余按钮不变。按比例着色见上文。

<img src="../assets/backfill.png" alt="「dsh-usage-bar」警告、「统计历史Tokens」按钮与回填进度条" width="100%">

<sub>示意图，效果图，请以实际为准。</sub>

旧对话没有自采历史时，对话区上方显示「dsh-usage-bar」警告和「统计历史Tokens」按钮；点击后扫描该会话日志，进度条会持续填充，填充期间一直显示「统计中」和「取消」，走到 100% 才显示「完成」；完成阶段按固定 25%/秒从当前值补满，然后把历史补进基线、警告消失、累计值显示为真实总量。

## 快速开始

### 环境要求

- DSH `>=0.3.0-rc.1`（见 `package.json` 的 `engines.dsh`）
- client bundle 在启动时加载，**装完必须重启 DSH**，刷新页面不够

### 安装

三种方式任选一种。

**从 npm：**

```bash
dsh plugin --profile <profile名> add dsh-usage-bar
```

**从 GitHub：**

```bash
dsh plugin --profile <profile名> add github:HydronPlus/dsh-usage-bar
```

`<profile名>` 是 `~/.dsh/profiles/` 下的目录名，本机是 `desktop`。

**本地开发（link）：** 把仓库克隆到任意目录，再 link 进 DSH profile。

自动安装：

```bash
node scripts/install-profile.mjs
```

脚本会把 profile 的 `package.json` 备份到 `resource/backups/`，再写入 link 依赖并追加 bundle。profile 路径默认取 `~/.dsh/profiles/desktop`，其它位置用环境变量 `CONTEXT_METER_PROFILE_DIR` 指定（不要用 `DSH_PROFILE`，那个变量 DSH 自己占用了）：

```bash
CONTEXT_METER_PROFILE_DIR=/path/to/profile node scripts/install-profile.mjs
```

手动安装——在 DSH profile 目录（通常是 `~/.dsh/profiles/desktop`）里：

1. `package.json` 的 `dependencies` 增加（路径换成你克隆到的位置，用正斜杠）：
   ```json
   "dsh-usage-bar": "link:<克隆目录>"
   ```
2. `package.json` 的 `dsh.profile.bundles` 追加 `"dsh-usage-bar"`。
3. 在 profile 目录运行 pnpm install（用 DSH 自带的 node 与 pnpm）：
   ```
   node "<DSH 安装目录>/resources/runtime/primary-runtime/dependencies/node/bin/node.exe" \
     "<DSH 安装目录>/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.cjs" install \
     --config.minimumReleaseAge=0 --registry=https://registry.npmmirror.com
   ```
4. 重启 DSH（client bundle 在启动时加载，刷新页面不够）。

> profile 的 `package.json` 必须是 UTF-8 **无 BOM**，带 BOM 会让 DSH 进入恢复模式。

### 使用

重启 DSH 后打开任意对话，进度条出现在会话头部「费用明细」右侧。

### 更新

```bash
dsh plugin --profile <profile名> add dsh-usage-bar@latest
```

### 回滚

从 profile 的 `dependencies` 删掉该条目、从 `dsh.profile.bundles` 删掉包名，再跑一次 pnpm install，重启。

插件在项目根写了三个运行时文件：`debug.log`、`disabled.json`、`tint.json`。它们不在 git 里，卸载后可以自行删除。除此之外不污染其它位置。

## 功能特性

### 左侧栏会话标题着色

左侧会话列表里，每个会话的标题按**该会话的累计计费输入**变色，和顶部进度条同一口径：

| 累计输入 / `window`（默认 500M） | 标题颜色 |
| --- | --- |
| 低于 `warn`（默认 60%，< 300M） | 保持原色 |
| `warn`–`danger`（默认 60%–80%，300M–400M） | 黄 `warnColor`（默认 `#e6a700`） |
| `danger` 及以上（默认 ≥ 80%，≥ 400M） | 红 `dangerColor`（默认 `#e5534b`） |

累计输入 = 这个会话历次请求的输入 token 总和。数据来源：cost-meter 账本 `~/.dsh/storages/cost-meter/ledger.json`（把每天 `sessions[].input + cacheRead` 累加）覆盖全部历史会话，billion-context `/__bili/stats` 的 `inputTokens` 作补充，插件自采文件 `~/.dsh/storages/dsh-usage-bar/usage.json` 作最后兜底，三者取较大值。整份统计每 6 秒刷新一次，每行颜色每 2.5 秒对齐一次。

阈值、窗口与显示开关可以在插件详情页底部的「配置」卡里改：顶部进度条开关、显示 token / 仅百分比、轮询间隔、进度条长度（120–400px）、`window`（上限 1000M，步进 25M）、绿 / 黄 / 红三个阈值（滑块，或彩色预览图上可拖拽的三角点，M token 与百分比输入框联动）、侧栏着色、标记停用按钮。改动会立即写进 `tint.json`，5 秒内生效，不用重启 DSH；颜色（`warnColor` / `dangerColor`）仍在 `tint.json` 里手改。`window` 同时决定顶部进度条的百分比与预警点。B-v0.5.0 新增：文字颜色提示开关、交接指令开关（含交接后旧对话处理：不处理 / 标记停用 / 归档会话，以及旧对话、新对话两段交接提示词：框外固定头不可改，只改框内要求段；A-v0.5.11 起提示词上方有「自定义提示词（实验性）」开关，默认关闭，关闭时使用内置要求段且输入框不可编辑）、两个数据源开关（`dsh-context`、`dsh-cost-meter`）；检测不到对应插件时开关自动关闭并标灰提示。

实现说明：侧栏没有可替换「标题」的槽位，所以插件在 `sidebar.session.row.leading` 挂了一个 `display:none` 的探针，沿 DOM 向上找到 class 含 `sessionRow` 的行容器，给行内所有叶子文本设内联 `color`（跳过相对时间）。**这是 DOM 层改动，宿主改版可能失效。** 如果颜色没出现，先看项目根的 `debug.log`。

### 会话行「标记停用」按钮

悬停在左侧某个对话上时，行尾会出现「…」菜单。**「…」左侧多了一个禁止符号（圆圈加斜杠）按钮**，悬停显示「标记停用」。

- 点一次：标题的正文部分压暗并加删除线；结尾的 `#N` 编号完全保持原样（原色、不压暗、不划线）；
- 压暗**不抹掉颜色**：该会话原本的黄 / 红仍然保留（按 62% 系数压暗），风险等级一眼可辨；
- 再点一次：取消，恢复原来的颜色规则；
- 这只影响显示，**不影响对话内容**，不会删除、归档或停止任何会话。

标记存在项目目录的 `disabled.json`（`{ "ids": { "<uuid>": { "at", "by" } } }`），重启 DSH 后仍在。`POST /context-meter/disabled` 用 `{ id, disabled }` 切换，`GET` 返回全部标记。

执行 `/handoff` 之后，原对话会自动进入标记停用状态。

### `/handoff` 交接指令

插件注册了两个命令（在输入框敲 `/` 就能看到）：

| 命令 | 作用 |
| --- | --- |
| `/handoff` | 生成本次对话的交接文件 → 新建「原名 #N」对话 → 自动给新对话发送「读取 AGENTS、README、MEMORY（若存在）与交接文件」的指令 |
| `/handoff-file` | 只生成交接文件，不动对话 |

<img src="../assets/handoff.png" alt="「/」命令菜单，handoff 与 handoff-file 两条高亮" width="100%">

标题递增规则：`Create` → `Create #2`，`Create #1` → `Create #2`，`Create #2` → `Create #3`。

交接文件写到 `<当前工作目录>/Handoff/handoff-<年月日>-<时分秒>.md`，文件名全英文；完整路径由模型在写完后单独一行给出。

<details>
<summary>程序发给旧对话和新对话的提示词</summary>

以下内容由程序发送（中文）；框外固定头不可编辑，设置里只能改框内的要求段（需先在提示词上方打开「自定义提示词」开关；默认关闭，关闭时使用内置要求段且框内不可编辑）；`[/名称]` 是运行时替换的变量（交接文件路径、标题、模式、权限、工作目录、全局 AGENTS 路径），尖括号 `<…>` 只是说明文字。

发给旧对话：

```text
请把本次对话的工作交接内容写成一份 Markdown 文档，保存到这个绝对路径：
[/path]

要求：
1. 正文用中文，Markdown 格式；第一行写成「# 工作交接：<本次对话的标题>」。
2. 至少包含：当前任务与目标、已完成的工作、修改过的文件（写完整绝对路径）、关键决策与原因、未完成事项与下一步、需要注意的约定或风险。
3. 额外注明：下一个对话应继承的工作模式（标准 / PTC 计划 / 创造等；没有特别指定就写「与当前对话一致」）、项目的工作目录（绝对路径）、GitHub 与 npm 上的发布状态、当前版本号。
4. 额外注明：执行 handoff 时的权限：[/permission]（值只写预设名本身，不要加粗、引号或句号）。
5. 额外注明：工作模式：[/mode]（值只写模式名本身，不要加粗、引号或句号）。
6. 只写确实发生在本次对话里的内容；不确定的标成「未确认」，不要编造。
7. 如果目标目录还不存在，请先创建。
8. 文件写完后，在你的回复最后单独一行输出：交接文件已生成：<完整路径>
```

发给新对话：

```text
这是一个从上一个对话接续的新对话。请先读取下面这些文件，了解当前状态，再开始工作：
1. [/agents]
2. [/cwd]/AGENTS.md（若存在）
3. [/cwd]/README.md（若存在）
4. [/cwd]/MEMORY/MEMORY.md（若存在）

交接文件（上一个对话的工作总结）：
[/path]

你的会话标题将由系统命名为「[/title]」。
继承的工作模式：[/mode]（没有特别说明就与上一个对话保持一致）。
本轮（第一轮）只读，不要删除任何文件。等你确认交接内容无误、了解项目与交接状态后，最早在第二轮对话再删除交接文件；判断不删除更合适就保留并说明原因。

读完后用两三句话概括你理解的当前状态和下一步，然后等我的指令。
```

</details>

## 文档

| 文档 | 内容 |
| --- | --- |
| [技术说明](../DETAIL.md) | 数据源与合并规则、host/client 两半、显示规则、DOM 着色、停用状态 |
| [开发笔记](../Development.md) | 目录约定、离线冒烟、调试通道、易踩点、验证清单、发布步骤 |
| [版本历史](../../VersionHistory.md) | 各版本的变更记录 |
| [发布记录](https://github.com/HydronPlus/dsh-usage-bar/releases) | 已发布的发布说明 |

## 工作原理

<img src="../assets/how-it-works.svg" alt="浏览器、宿主与数据源的连接方式" width="100%">

<sub>示意图，效果图，请以实际为准。交互版：[how-it-works.html](../assets/how-it-works.html)（下载后用浏览器打开）。</sub>

浏览器直连 18787 会被 CORS 拦截（统计服务不带 ACAO 头），读 `~/.dsh` 也没有权限，所以必须由 host 中转。第三个来源由插件自己从 `assistant/message` 事件写入。

## 常见问题

### 全新对话为什么显示 `-- / 500M`？

<details>
<summary>查看回答</summary>

跑完第一轮之前所有来源都没有记录，跑完一轮后出现数字。分母是 `tint.json` 的 `window`（默认 500M），空态文案用同一个值。没装 cost-meter / billion-context 时，自采从空开始，只算装上之后的新对话；旧对话会在对话区上方显示「dsh-usage-bar」，点「统计历史Tokens」可补算。

</details>

### 很老的对话为什么也一直显示 `--`？

<details>
<summary>查看回答</summary>

它们早于所有可用来源：cost-meter 账本的保留范围、本次 billion-context 进程，以及插件自采（装上之后才开始记账）。现在可以在对话区上方点「统计历史Tokens」，让插件扫描该会话日志补算；只有连会话日志都找不到时，才会一直显示 `--`。

</details>

### 顶栏为什么没有出现进度条？

<details>
<summary>查看回答</summary>

插件注册在 `conversation.session.header.actions`、order 2。如果宿主那条 header 的 actions 区域宽度不够，会被裁掉或淡出——这是 slot 契约，不是 bug。

</details>

### 界面文案为什么是中文？

<details>
<summary>查看回答</summary>

插件文案是中文硬编码，未接 Client locale 服务（`locale/*.json` 仅用于插件管理器展示）。多语言化属于后续工作。

</details>

### 侧栏颜色突然不生效了？

<details>
<summary>查看回答</summary>

着色依赖 DOM 结构，宿主改版后行容器 class 可能变化。先看项目根的 `debug.log`：每个会话首次着色时会写入 pct、阈值和命中的元素数量。

</details>

### 黄色警告什么时候出现、什么时候消失？

<details>
<summary>查看回答</summary>

不需要常驻。警告只在「自采缺历史、并且 cost-meter / billion-context 都没有这个会话数据」时出现；点「统计历史Tokens」按真实进度扫描，完成后显示「完成」约 1 秒后自动消失。

</details>

## 许可证

[MIT](../../LICENSE)
