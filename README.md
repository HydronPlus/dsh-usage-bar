<div align="center">

<img src="docs/assets/logo.svg" alt="dsh-usage-bar logo" width="125">

# dsh-usage-bar

### A live progress bar for the cumulative billed input tokens of a DSH session.

**Know when the context is about to run out, before it does.**

[![GitHub stars](https://img.shields.io/github/stars/HydronPlus/dsh-usage-bar?style=flat-square&label=stars)](https://github.com/HydronPlus/dsh-usage-bar/stargazers)
[![npm downloads](https://img.shields.io/npm/dm/dsh-usage-bar?style=flat-square&label=npm%20downloads)](https://www.npmjs.com/package/dsh-usage-bar)
[![license](https://img.shields.io/badge/license-MIT-f4c430?style=flat-square)](LICENSE)

**English** · [简体中文](docs/readme/README_zh.md)

[Quick start](#quick-start) · [Features](#features) · [Documentation](#documentation) · [Releases](https://github.com/HydronPlus/dsh-usage-bar/releases) · [FAQ](#faq)

</div>

> [!IMPORTANT]
> Install from the [npm package](https://www.npmjs.com/package/dsh-usage-bar) or this repository. A copied README does not make a download official.

---

## What it does

`dsh-usage-bar` adds one persistent line to the DSH session header — the row that already holds `Create #1`, `标准模式` and `费用明细`. The bar sits right after the billing entry and before the sub-agent counter, and shows the cumulative input, the configured ceiling and the ratio.

It measures **cumulative billed input**: every input token this conversation has sent so far, including the system prompt, tool schemas and the full history that is re-sent on every turn. It is **not** the context-window occupancy.

The bar and both numbers change colour by ratio: green up to `green` (default 30%), white to `warn`, yellow from the `warn` threshold, red from `danger` (defaults 60% / 80%). The track's yellow and red hatching zones follow the same `warn` / `danger` thresholds, and once the configured `window` is reached the bar stays full and red. The green band (0–`green`) also shows green hatching on the part not yet covered by the fill, so the green zone reads as textured while the fill itself stays solid.

| Metric | Source |
| --- | --- |
| Cumulative input `inputTokens` | Primary: `ledger.json` from `cost-meter` (`input + cacheRead`, summed across days). Fallback 1: `sessions[].inputTokens` from `billion-context`. Fallback 2: the plugin's own usage store |
| Context window usage `contextTokens / contextWindow` | `billion-context` `/__bili/stats` |
| Requests and folded blocks | The larger value of the available sources |

Every source is a lower bound — `billion-context` only remembers sessions this process has seen, the `cost-meter` ledger is capped in length, and the self-sampled store only counts usage after this plugin was installed — so the merge takes the larger value and keeps a `source` field saying which ones were used. When `cost-meter` and `billion-context` are both absent, the plugin still records new usage from DSH's `assistant/message` events into `~/.dsh/storages/dsh-usage-bar/usage.json`, so the bar keeps working on its own (it starts empty and only counts new turns). If an older conversation has no self-sampled history, the conversation area shows a「dsh-usage-bar」warning above the chat; click「统计历史Tokens」to scan that session's log and fold its history into the baseline. Only the current session is scanned.

The project was originally named ContextMeter; `dsh-usage-bar` is the public name.

<img src="docs/assets/quickstart-actual.png" alt="Actual DSH header with the usage bar" width="100%">

<sub>Actual screenshot from a running DSH session — the bar sits next to the billing entry.</sub>

## Supported languages

- Simplified Chinese (zh-CN) — the bar's interface text

The interface strings are currently Simplified Chinese only; this README and the technical notes are written in English.

## Screenshots

<img src="docs/assets/hero.png" alt="Header bar in four colour states: green 25%, white 50%, yellow 70%, red 92%" width="100%">

<sub>Illustration only; the actual UI may differ.</sub>

The header bar changes colour with the cumulative billed input ratio: green below `green` (default 30%), white to `warn`, yellow from `warn`, red from `danger`. The hatched warning zones move with the thresholds, and the green band shows green hatching on the part not yet covered by the fill.

<img src="docs/assets/sidebar.png" alt="Sidebar session row with the ∅ disable button, in normal and disabled states" width="100%">

<sub>Illustration only; the actual UI may differ.</sub>

The ∅ button on the right of a session title toggles the disabled look: the title dims and gets a strikethrough. Title colouring by ratio is described above.

<img src="docs/assets/backfill.png" alt="Only-new-tokens warning with a count-previous button, and a backfill progress bar" width="100%">

<sub>Illustration only; the actual UI may differ.</sub>

When an older conversation has no self-sampled history, the conversation area shows a「dsh-usage-bar」warning with a「统计历史Tokens」button. The button scans that session's log and shows a progress bar; while it fills it keeps showing「统计中」and the「取消」button, and only switches to「完成」at 100%. The fill advances at a fixed 25% per second from the current value, then the history is folded into the baseline, the warning disappears, and the bar shows the total.

## Quick start

### Requirements

- DSH `>=0.3.0-rc.1` (see `engines.dsh` in `package.json`)
- The client bundle loads at startup, so **restart DSH after installing** — reloading the page is not enough

### Install

```bash
dsh plugin --profile <profile> add dsh-usage-bar
```

Or straight from this repository:

```bash
dsh plugin --profile <profile> add github:HydronPlus/dsh-usage-bar
```

`<profile>` is the directory name under `~/.dsh/profiles/`, usually `desktop`.

### Use

Restart DSH and open any conversation. The bar appears in the header next to the billing entry.

### Update

```bash
dsh plugin --profile <profile> add dsh-usage-bar@latest
```

## Features

### Configure in the plugin page

Open **Plugins → dsh-usage-bar** and scroll to the **Configure** card at the bottom of the detail page. The card edits the header bar switch, token / percent display, poll interval, bar length, `window` (up to 1000M, step 25M), the green / warn / danger thresholds (sliders, or a colour preview with draggable handles and live token / percent inputs), sidebar tinting and the disable button; changes are written to `tint.json` right away and take effect within 5 seconds. Colors (`warnColor` / `dangerColor`) stay hand-edited in `tint.json`. B-v0.5.0 adds a text colour hint switch, a handoff switch (with the old conversation's post-handoff action: do nothing / mark disabled / archive, plus old and new handoff prompts whose fixed headers are read-only and whose body is editable) and two data-source switches (`dsh-context`, `dsh-cost-meter`). Missing source plugins are detected automatically, shown as off and flagged in the card.

### Session row tinting

Session titles in the sidebar follow the same numbers: yellow from `warn`, red from `danger`, both measured against `window` in `tint.json`. The same file also accepts `warnColor` / `dangerColor`; `window`, thresholds and the display switches can also be edited in the detail page's Configure card; all fields take effect within 5 seconds, without restarting DSH.

### Mark as disabled

Hovering a session reveals a ∅ button left of the `…` menu. Clicking it dims the title and strikes it through while keeping the `#N` suffix readable, so a handed-off conversation stands out in the list. It only changes how the row looks — nothing is deleted, archived or stopped. The state is stored in `disabled.json` and survives restarts.

### Handoff commands

Two slash commands appear in the `/` menu: `/handoff` writes a handoff file, opens a new conversation and sends it the reading list; `/handoff-file` only writes the file.

<img src="docs/assets/handoff.png" alt="Slash command menu with handoff and handoff-file highlighted" width="100%">

<sub>Illustration only; the actual UI may differ.</sub>

<details>
<summary>Prompts sent to the old and new conversations</summary>

The plugin sends these prompts as-is (Chinese). Lines outside the edit box are fixed and cannot be edited; only the body below the header is editable in settings — turn on the "Custom prompt" switch above the boxes first (experimental, off by default; while off the built-in body is used and the boxes are read-only). `[/name]` variables and angle-bracketed placeholders are replaced at runtime.

Prompt to the old conversation:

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

Prompt to the new conversation:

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

## Documentation

| Document | Contents |
| --- | --- |
| [Technical notes](docs/DETAIL.md) | Data sources, host and client halves, DOM tinting, disable state |
| [Development notes](docs/Development.md) | Directory layout, offline smoke test, debug channel, release steps |
| [Version history](VersionHistory.md) | Published version history |
| [Releases](https://github.com/HydronPlus/dsh-usage-bar/releases) | Published release notes |

## How it works

<img src="docs/assets/how-it-works.svg" alt="How the browser, host and data sources connect" width="100%">

<sub>Illustration only; the actual UI may differ. Interactive version: [how-it-works.html](docs/assets/how-it-works.html) (download and open in a browser).</sub>


The browser cannot call port 18787 directly — the stats service sends no CORS headers — and cannot read `~/.dsh`, so the host half proxies all three sources. The third one is written by the plugin itself from `assistant/message` events.

## FAQ

### Why does a brand-new conversation show `-- / 500M`?

<details>
<summary>Show answer</summary>

No source has a record until the first turn completes. The numbers appear after that turn. The denominator is `window` from `tint.json` (500M by default), and the empty label uses the same value. Without `cost-meter` / `billion-context`, the self-sampled store starts empty and only counts new turns; older conversations show the「dsh-usage-bar」warning above the conversation area, with a button to backfill.

</details>

### Why do very old conversations still show `--`?

<details>
<summary>Show answer</summary>

They predate every available source: the `cost-meter` ledger retention window, the current `billion-context` process, and the self-sampled store (which only starts when this plugin is installed). Use the「统计历史Tokens」button above the conversation area to scan that session's log and backfill its history; only when the log itself is missing will the bar stay at `--`.

</details>

### Why is there no bar in the header?

<details>
<summary>Show answer</summary>

The plugin registers at `conversation.session.header.actions` with order 2. If that action area is too narrow, the host clips or fades the content — that is the slot contract, not a bug.

</details>

### Why are the labels in Chinese?

<details>
<summary>Show answer</summary>

The UI strings are hard-coded Chinese; `locale/*.json` is only used by the plugin manager. Localizing the bar is tracked as future work.

</details>

## License

[MIT](LICENSE)
