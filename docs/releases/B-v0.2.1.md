# dsh-usage-bar: B-v0.2.1

**Beta Release · 2026-12-05**

Documentation-only release: the logo is now a square that reads on light and dark backgrounds, and both languages in the release notes can be folded.

## English

<details open>
<summary>English</summary>

### Changed

- The logo is now a 208×208 white square with the mark moved down and the wordmark moved up, so it stays readable on the black GitHub header.
- The release notes fold both English and Simplified Chinese; English stays open by default.
- The Chinese README documents table now links to Releases, and the layout screenshot sits right under the first introduction paragraph.

### Fixed

- The old logo was invisible on a black background and looked too tall.

### Upgrade

```bash
dsh plugin --profile <profile> add dsh-usage-bar@0.2.1
```

Requires DSH `>=0.2.0-rc.1`; restart DSH after installing (a page refresh is not enough).

### Known limitations

- No functional changes in this release.

</details>

## 简体中文

<details>
<summary>简体中文</summary>

### 变更

- logo 改为 208×208 正方形白底：图标下移、文字上移，「dsh-usage-bar」与图标居中对齐，在黑色背景上也清晰。
- Release 正文的英文与简体中文都改为可折叠，英文默认展开。
- 中文 README 文档表补「发布记录」入口；布局实际截图移到简介第一段之后。

### 修复

- 旧 logo 在黑色背景不可见、文字偏低导致整体显得过长。

### 升级

```bash
dsh plugin --profile <profile> add dsh-usage-bar@0.2.1
```

要求 DSH `>=0.2.0-rc.1`；安装后需要重启 DSH（只刷新页面不够）。

### 已知限制

- 本版本没有功能变更。

</details>
