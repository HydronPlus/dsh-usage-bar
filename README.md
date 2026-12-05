<div align="center">

**English** · [简体中文](docs/readme/README_zh.md)

# dsh-usage-bar

<img src="docs/assets/logo.svg" alt="dsh-usage-bar logo" width="120">

### A live progress bar for the cumulative billed input tokens of a DSH session.

**Know when the context is about to run out, before it does.**

[![npm downloads](https://img.shields.io/npm/dm/dsh-usage-bar?style=flat-square&label=npm%20downloads)](https://www.npmjs.com/package/dsh-usage-bar)
[![license](https://img.shields.io/badge/license-MIT-f4c430?style=flat-square)](LICENSE)

[Quick start](#quick-start) · [Features](#features) · [Documentation](#documentation) · [FAQ](#faq)

</div>

> [!IMPORTANT]
> Install from the [npm package](https://www.npmjs.com/package/dsh-usage-bar) or this repository. A copied README does not make a download official.

---

## Overview

`dsh-usage-bar` adds one persistent line to the DSH session header — the row that already holds `Create #1`, `标准模式` and `费用明细`. The bar sits right after the billing entry and before the sub-agent counter:

```
累计计费输入 Tokens  [▓▓▓▓░░░░░░]  250M / 500M · 50.0%
```

It measures **cumulative billed input**: every input token this conversation has sent so far, including the system prompt, tool schemas and the full history that is re-sent on every turn. It is **not** the context-window occupancy.

The bar and both numbers change colour by ratio: green up to 40%, white to 60%, yellow from the `warn` threshold, red from `danger` (defaults 60% / 80%). The track's yellow and red hatching zones follow the same `warn` / `danger` thresholds, and once the configured `window` is reached the bar stays full and red. The green band (0–40%) also shows green hatching on the part not yet covered by the fill, so the green zone reads as textured while the fill itself stays solid.

| Metric | Source |
| --- | --- |
| Cumulative input `inputTokens` | Primary: `ledger.json` from `cost-meter` (`input + cacheRead`, summed across days). Fallback 1: `sessions[].inputTokens` from `billion-context`. Fallback 2: the plugin's own usage store |
| Context window usage `contextTokens / contextWindow` | `billion-context` `/__bili/stats` |
| Requests and folded blocks | The larger value of the available sources |

Every source is a lower bound — `billion-context` only remembers sessions this process has seen, the `cost-meter` ledger is capped in length, and the self-sampled store only counts usage after this plugin was installed — so the merge takes the larger value and keeps a `source` field saying which ones were used. When `cost-meter` and `billion-context` are both absent, the plugin still records new usage from DSH's `assistant/message` events into `~/.dsh/storages/dsh-usage-bar/usage.json`, so the bar keeps working on its own (it starts empty and only counts new turns). If an older conversation has no self-sampled history, the conversation area shows a「dsh-usage-bar」warning above the chat; click「统计历史Tokens」to scan that session's log and fold its history into the baseline. Only the current session is scanned.

The project was originally named ContextMeter; `dsh-usage-bar` is the public name.

## Screenshots

<img src="docs/assets/hero.png" alt="Header bar in four colour states: green 25%, white 50%, yellow 70%, red 92%" width="100%">

The header bar changes colour with the cumulative billed input ratio: green below 40%, white to 60%, yellow from `warn`, red from `danger`. The hatched warning zones move with the thresholds, and the green band shows green hatching on the part not yet covered by the fill.

<img src="docs/assets/sidebar.png" alt="Sidebar session titles tinted green, yellow and red, plus one disabled row" width="100%">

Session titles in the sidebar follow the same ratio. The last row shows the disabled state: dimmed body, strikethrough, and the trailing `#N` kept in its original colour.

<img src="docs/assets/backfill.png" alt="Only-new-tokens warning with a count-previous button, and a backfill progress bar" width="100%">

When an older conversation has no self-sampled history, the conversation area shows a「dsh-usage-bar」warning with a「统计历史Tokens」button. The button scans that session's log and shows a progress bar that keeps filling up to 100%; a「取消」button stops waiting while it runs. The completed bar takes about 1.5 seconds to fill up and then stays for about 1 second, then the history is folded into the baseline, the warning disappears, and the bar shows the total.

## Quick start

### Requirements

- DSH `>=0.2.0-rc.1` (see `engines.dsh` in `package.json`)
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

### Session row tinting

Session titles in the sidebar follow the same numbers: yellow from `warn`, red from `danger`, both measured against `window` in `tint.json`. The same file also accepts `warnColor` / `dangerColor`; all fields take effect within 5 seconds, without restarting DSH.

### Mark as disabled

Hovering a session reveals a ∅ button left of the `…` menu. Clicking it dims the title and strikes it through while keeping the `#N` suffix readable, so a handed-off conversation stands out in the list. It only changes how the row looks — nothing is deleted, archived or stopped. The state is stored in `disabled.json` and survives restarts.

### Handoff commands

Two slash commands appear in the `/` menu: `/handoff` writes a handoff file, opens a new conversation and pre-fills its draft; `/handoff-file` only writes the file.

## Documentation

| Document | Contents |
| --- | --- |
| [简体中文](docs/readme/README_zh.md) | Full Chinese README, including local link installation and rollback |
| [Technical notes](docs/DETAIL.md) | Data sources, host and client halves, DOM tinting, disable state |
| [Development notes](docs/Development.md) | Directory layout, offline smoke test, debug channel, release steps |
| [CHANGELOG](CHANGELOG.md) | Version history |
| [Version log](Versions/README.md) | R/A/B version index and per-version change log |

## How it works

```
Browser (src/client.js)          host (src/index.js)                       source
  fetch /context-meter/stats ──► webServer route (same origin) ──┬──► ~/.dsh/storages/cost-meter/ledger.json
        polls every 4 s          reads files / fetches on Node   ├──► 127.0.0.1:18787/__bili/stats
                                                                  └──► ~/.dsh/storages/dsh-usage-bar/usage.json
```

The browser cannot call port 18787 directly — the stats service sends no CORS headers — and cannot read `~/.dsh`, so the host half proxies all three sources. The third one is written by the plugin itself from `assistant/message` events.

## FAQ

### Why does a brand-new conversation show `-- / 500M`?

No source has a record until the first turn completes. The numbers appear after that turn. The denominator is `window` from `tint.json` (500M by default), and the empty label uses the same value. Without `cost-meter` / `billion-context`, the self-sampled store starts empty and only counts new turns; older conversations show the「dsh-usage-bar」warning above the conversation area, with a button to backfill.

### Why do very old conversations still show `--`?

They predate every available source: the `cost-meter` ledger retention window, the current `billion-context` process, and the self-sampled store (which only starts when this plugin is installed). Use the「统计历史Tokens」button above the conversation area to scan that session's log and backfill its history; only when the log itself is missing will the bar stay at `--`.

### Why is there no bar in the header?

The plugin registers at `conversation.session.header.actions` with order 2. If that action area is too narrow, the host clips or fades the content — that is the slot contract, not a bug.

### Why are the labels in Chinese?

The UI strings are hard-coded Chinese; `locale/*.json` is only used by the plugin manager. Localizing the bar is tracked as future work.

### How do I keep the yellow warning visible?

For layout testing, set `"forceWarn": true` in `tint.json`; the client picks it up within 5 seconds and it survives restarts. Alternatively run `localStorage.setItem('cm-warn', 'always')` in DevTools — that only works for the current origin, so it is lost when the GUI port changes.

## License

[MIT](LICENSE)
