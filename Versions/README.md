# 版本日志

本目录记录 dsh-usage-bar 的每次版本变更。规则见 `C:\Agents Workspace\Shared\Standards\Versioning.md`（本机共享规范，不在本仓库内）。

## 当前状态

- 当前开发版：`B-v0.2.0`（Beta Release）
- 最近发布版：`R-v0.1.0`（Official Release，npm `0.1.0` / tag `v0.1.0`）
- 下一次公开测试目标：`B-v0.2.0`（Beta Release，本地快照，暂不发布）

## 索引

| 版本名称 | 版本号 | 日期 | 状态 | 日志 | Release |
| --- | --- | --- | --- | --- | --- |
| Beta Release | B-v0.2.0 | 2026-12-05 | 开发中 | [B-v0.2.0](Beta%20Release/B-v0.2.0.md) | — |
| Alpha Release | A-v0.1.8 | 2026-12-05 | 历史 | [A-v0.1.8](Alpha%20Release/A-v0.1.8.md) | — |
| Alpha Release | A-v0.1.7 | 2026-12-05 | 历史 | [A-v0.1.7](Alpha%20Release/A-v0.1.7.md) | — |
| Alpha Release | A-v0.1.6 | 2026-12-05 | 历史 | [A-v0.1.6](Alpha%20Release/A-v0.1.6.md) | — |
| Alpha Release | A-v0.1.5 | 2026-12-05 | 历史 | [A-v0.1.5](Alpha%20Release/A-v0.1.5.md) | — |
| Alpha Release | A-v0.1.4 | 2026-12-05 | 历史 | [A-v0.1.4](Alpha%20Release/A-v0.1.4.md) | — |
| Alpha Release | A-v0.1.3 | 2026-12-05 | 历史 | [A-v0.1.3](Alpha%20Release/A-v0.1.3.md) | — |
| Alpha Release | A-v0.1.1 | 2026-12-05 | 历史 | [A-v0.1.1](Alpha%20Release/A-v0.1.1.md) | — |
| Alpha Release | A-v0.1.0 | 2026-12-05 | 历史 | [A-v0.1.0](Alpha%20Release/A-v0.1.0.md) | — |
| Official Release | R-v0.1.0 | 2026-12-05 | 已发布 | [R-v0.1.0](Official%20Release/R-v0.1.0.md) | [tag v0.1.0](https://github.com/HydronPlus/dsh-usage-bar/tree/v0.1.0) |

## 命名

- 目录名用版本名称全称：`Versions/Alpha Release/`、`Versions/Beta Release/`、`Versions/Official Release/`；
- 日志文件名用版本号简称：`A-vX.Y.Z.md` / `B-vX.Y.Z.md` / `R-vX.Y.Z.md`；
- 标题两行：第一行 `dsh-usage-bar: A-vX.Y.Z`，第二行 `Alpha Release-A-vX.Y.Z`；
- 单独引用写版本号 `A-vX.Y.Z`，同时标明项目名和版本号时才写 `dsh-usage-bar: A-vX.Y.Z`；
- `package.json.version` 和 git tag 只使用纯 `X.Y.Z` / `vX.Y.Z`；
- 同号例外：`R-v0.1.0` 已发布，`A-v0.1.0` 作为规范起点，不 tag、不发 Release、不 publish；下一个 B/R 用 0.2.0+。

## 如何新增

```bash
node scripts/version.mjs new A 0.1.4
# 同时把 package.json.version 改成 0.1.4
node scripts/version.mjs check
```

`new` 后的 `A` / `B` / `R` 是脚本参数简称；脚本生成两行标题、版本名称占位，目录用全称，版本名称需要手工填写。

没有脚本时，复制 [`_template.md`](_template.md) 改名填写。

## 与 CHANGELOG 的关系

`CHANGELOG.md` 只记 B/R 发布级、用户可读的变更；本目录记全量，包括 A 的内部迭代。
