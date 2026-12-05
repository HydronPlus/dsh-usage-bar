# dsh-usage-bar

> 项目原名 ContextMeter，对外发布名 `dsh-usage-bar`。

在 DSH 会话头部那一行（`Create #1` / `创造模式` / `费用明细` 同一行）显示一条常驻进度条，排在「费用明细」之后、「x 个子智能体」之前：

```
累计计费输入Tokens  [▓▓▓▓░░░░░░]  250M / 500M · 50.0%
```

进度条本体颜色按 0–40% 绿、40–60% 白、60–80% 黄、80–100% 红变化，两个数字同色；轨道上 60–80% 是黄斜纹、80–100% 是红斜纹警示区。超过 500M 进度条按 100% 填满并保持红色。

## 它显示什么

累计计费输入 = 这个会话到目前一共发送过多少输入 token（含每轮重发的系统提示、工具 schema、全部历史），不是窗口占用率。

| 指标 | 来源 |
|---|---|
| 累计计费输入 `inputTokens` | 主：cost-meter 账本 `ledger.json` 的 `input + cacheRead` 跨天求和；补：billion-context `sessions[].inputTokens` |
| 上下文窗口占用 `contextTokens / contextWindow` | billion-context `/__bili/stats` |
| 轮次 `requests`、折叠块 `blocks` | 两个来源取较大 / 较大 |

两个来源都只是下界：billion-context 只记得本进程见过的会话，cost-meter 账本有长度上限。所以合并时取较大值，并保留 source 字段说明实际用了谁。

## 架构

```
浏览器 (src/client.js)            host (src/index.js)                        数据源
  fetch /context-meter/stats  ──►  webServer 路由（同源）   ──┬──►  ~/.dsh/storages/cost-meter/ledger.json
       每 4 秒轮询                  Node 侧读文件 / fetch          └──►  127.0.0.1:18787/__bili/stats
```

浏览器直连 18787 会被 CORS 拦截（统计服务不带 ACAO 头），读 `~/.dsh` 也没有权限，所以必须由 host 中转。

## 安装

三种方式任选一种。装完都要**重启 DSH**（client bundle 在启动时加载，刷新页面不够）。

### 从 npm

```bash
dsh plugin --profile <profile名> add dsh-usage-bar
```

`<profile名>` 是 `~/.dsh/profiles/` 下的目录名，本机是 `desktop`。

### 从 GitHub

```bash
dsh plugin --profile <profile名> add github:HydronPlus/dsh-usage-bar
```

### 本地开发（link）

把仓库克隆到任意目录，再 link 进 DSH profile。

#### 自动安装

```bash
node scripts/install-profile.mjs
```

脚本会把 profile 的 `package.json` 备份到 `resource/backups/`，再写入 link 依赖并追加 bundle。
profile 路径默认取 `~/.dsh/profiles/desktop`，其它位置用环境变量 `CONTEXT_METER_PROFILE_DIR` 指定（不要用 `DSH_PROFILE`，那个变量 DSH 自己占用了）：

```bash
CONTEXT_METER_PROFILE_DIR=/path/to/profile node scripts/install-profile.mjs
```

#### 手动安装

在 DSH profile 目录（通常是 `~/.dsh/profiles/desktop`）里：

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

## 回滚

从 profile 的 `dependencies` 删掉该条目、从 `dsh.profile.bundles` 删掉包名，再跑一次 pnpm install，重启。

插件在项目根写了三个运行时文件：`debug.log`、`disabled.json`、`tint.json`。它们不在 git 里，卸载后可以自行删除。除此之外不污染其它位置。

## 已知限制

- 全新对话在跑完第一轮之前两个来源都没有记录，显示 `-- / 500M`；跑完一轮后出现数字。
- 更老的对话（早于 cost-meter 账本保留范围，且本次进程没被 billion-context 见过）仍然显示 `--`。
- 位置注册在 `conversation.session.header.actions`，order 2；如果宿主那条 header 的 actions 区域宽度不够，会被裁掉或淡出（slot 契约如此）。
- 文案是中文硬编码，未接 Client locale 服务（`locale/*.json` 仅用于插件管理器展示）。

## `/handoff` 交接指令

插件注册了两个命令（在输入框敲 `/` 就能看到）：

| 命令 | 作用 |
| --- | --- |
| `/handoff` | 生成本次对话的交接文件 → 新建「原名 #N」对话 → 在新对话草稿里预填「读取 AGENTS 与交接文件」的指令 |
| `/handoff-file` | 只生成交接文件，不动对话 |

标题递增规则：`Create` → `Create #2`，`Create #1` → `Create #2`，`Create #2` → `Create #3`。

交接文件写到 `<当前工作目录>/Handoff/handoff-<年月日>-<时分秒>.md`，文件名全英文；完整路径由模型在写完后单独一行给出。

两个命令都显示在 `/` 菜单里，描述分别是这两个用途。

## 左侧栏会话标题着色

左侧会话列表里，每个会话的标题按**该会话的累计计费输入**变色，和顶部进度条同一口径：

| 累计输入 / 500M | 标题颜色 |
| --- | --- |
| 0–60%（< 300M） | 保持原色 |
| 60–80%（300M–400M） | 黄 `#e6a700` |
| 80% 及以上（≥ 400M） | 红 `#e5534b` |

累计输入 = 这个会话历次请求的输入 token 总和（含每轮重发的系统提示、工具 schema、全部历史）。数据来源：

1. cost-meter 账本 `~/.dsh/storages/cost-meter/ledger.json`，把每天的 `sessions[].input + cacheRead` 累加，覆盖全部历史会话；
2. billion-context `/__bili/stats` 的 `inputTokens`，作为补充。

两个来源取较大值。整份统计每 6 秒刷新一次，每行的颜色每 2.5 秒对齐一次。

阈值在 `tint.json` 里（`warn` / `danger` / `window`），改完 5 秒内生效，不用重启 DSH。

实现说明：侧栏没有可替换「标题」的槽位，所以插件在 `sidebar.session.row.leading` 挂了一个 `display:none` 的探针，沿 DOM 向上找到 class 含 `sessionRow` 的行容器，给行内所有叶子文本设内联 `color`（跳过相对时间）。**这是 DOM 层改动，宿主改版可能失效**。

如果颜色没出现，先看项目根的 `debug.log`：每个会话首次着色时会写入 pct、阈值和命中的元素数量。

## 会话行「标记停用」按钮

悬停在左侧某个对话上时，行尾会出现「…」菜单。**「…」左侧多了一个禁止符号（圆圈加斜杠）按钮**，悬停显示「标记停用」。

- 点一次：标题的**正文部分压暗并加删除线**；结尾的 `#N` 编号**完全保持原样**（原色、不压暗、不划线）；
- 压暗**不抹掉颜色**：该会话原本的黄 / 红仍然保留（颜色按 62% 系数压暗），风险等级一眼可辨；
- 再点一次：取消，恢复原来的颜色规则；
- 这只影响显示，**不影响对话内容**，不会删除、归档或停止任何会话。

标记存在项目目录的 `disabled.json`（`{ "ids": { "<uuid>": { "at", "by" } } }`），重启 DSH 后仍在。`POST /context-meter/disabled` 用 `{ id, disabled }` 切换，`GET` 返回全部标记。

执行 `/handoff` 之后，**原对话会自动进入标记停用状态**（交给新对话继续，原对话在侧栏一眼可辨）。

实现说明：按钮注册在 `sidebar.workspaces.session.row.action`（槽位 `order: -100` 让按钮排在「…」之前；按钮自身再以 CSS `order:-1` 排在该动作区最前）。为了让编号不受影响，停用期间会把标题临时拆成「正文」和「编号」两个 span 分别设样式，取消时合并回去；每轮 tick 自愈，React 重建标题后下次会重新拆。

## 发布

发布前检查：

1. `package.json` 的 `name`、`cordis.patch.yml` 的 `name`、`src/client.js` 里 `__ModuleLoader__.load({ id })` 三处必须是同一个字符串 `dsh-usage-bar`。加载器按**包名**匹配模块工厂，三者不一致时会二次拉取同一个 bundle 并抛 `duplicate factory registration`，表现为启动横幅 `web boot: … did not activate`。
2. `npm pack --dry-run` 核对包内容（`files` 白名单，不含 `memory/`、`resource/`、`node_modules/`）。
3. `node tests/smoke.mjs` 全绿。

发布：

```bash
npm publish --registry=https://registry.npmjs.org
git tag v0.1.0
git push origin main --tags
```

npm 发布必须走官方源，npmmirror 等镜像只能读不能发。
