# dsh-usage-bar: B-v0.4.0

**Beta Release · 2026-12-06**

`/handoff` is now a fully automatic flow, and the handoff dialog and plugin page are refreshed.

## English

<details open>
<summary>English</summary>

### Addition

- `/handoff` now creates the new conversation automatically and sends it the reading list right away, instead of leaving a draft that needed Enter.
- The handoff dialog follows the new conversation: both sides show the same record and progress, and closing it on either side closes both.
- Permissions and plan mode are set automatically during the run and restored to their previous state afterwards.
- The handoff prompt now records the inherited work mode, the project location and the publish state.
- The plugin page shows the full name "dsh-usage-bar Cumulative Input Meter", a short overview page and the new logo.

### Changes

- The handoff dialog matches the warning banner palette, aligns to the composer and is narrower.
- Progress text reads "completed x/y" instead of "remaining steps x/y".

### Fixes

- The "mark disabled" button no longer stops responding while a reply is streaming.
- A failed session creation falls back to the draft and restores the previous permissions and plan tier.
- Cancelling a handoff restores both permissions and the plan tier.
- Permission and work-mode values are parsed after stripping Markdown formatting.
- The handoff card no longer reappears after switching away and back.
- Handoff failures and cleanup problems are written to `debug.log` and surfaced with a visible notice.

### Upgrade

```bash
dsh plugin --profile <profile> add dsh-usage-bar@0.4.0
```

Requires DSH `>=0.2.0-rc.1`; restart DSH after installing (a page refresh is not enough).

### Known limitations

- Without billion-context on port 18787, only the cost-meter ledger is used.
- Sidebar tinting depends on the host DOM, so it is the first thing to break when the host layout changes.

</details>

## 简体中文

<details>
<summary>简体中文</summary>

### 新增

- `/handoff` 现在自动新建对话并直接发送读取清单，不再停在草稿里等待回车。
- 交接弹窗跟随新对话：两边显示同一条记录和同一进度，任意一侧关闭两边同步消失。
- 交接期间自动处理权限与计划档位，结束后恢复交接前的设置。
- 交接词记录继承的工作模式、项目位置与发布状态，新对话可直接沿用。
- 插件页显示完整名称「dsh-usage-bar 累计输入进度条」，详情页改为简要介绍并启用新 logo。

### 变更

- 交接弹窗改用与顶部警告条一致的配色，位置对齐对话输入框中心，宽度收窄。
- 交接进度文案由「剩余步骤 x/y」改为「已完成 x/y」。

### 修复

- 对话输出过程中「标记停用」按钮点击无效的问题。
- 交接新建对话失败时回退为草稿，并恢复原对话的权限与计划档位。
- 取消交接后权限与计划档位不恢复的问题。
- 交接词里的加粗、引号或句号导致权限和工作模式解析失败的问题。
- 完成交接后切换对话再切回时重复弹出交接卡片的问题。
- 交接失败与交接收尾异常现在会写入 `debug.log` 并给出可见提示，不再静默。

### 升级

```bash
dsh plugin --profile <profile> add dsh-usage-bar@0.4.0
```

要求 DSH `>=0.2.0-rc.1`；安装后需要重启 DSH（只刷新页面不够）。

### 已知限制

- billion-context 未运行（18787 端口不可用）时只退化到 cost-meter 账本。
- 侧栏着色依赖宿主 DOM 结构，宿主改版后这里最先失效。

</details>
