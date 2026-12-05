# dsh-usage-bar: <B|R>-vX.Y.Z

**<Beta Release | Official Release> · YYYY-MM-DD**

（一句话摘要，写明这一版最重要的变化。）

## English

<details open>
<summary>English</summary>

### Highlights

（仅 Official Release 保留本节；Beta Release 删除。）

- 一句话一条，写这一版最值得说的 2–4 个变化。

### Addition

- 一句话一条，按重要性从高到低。

### Changed

- 一句话一条。

### Fixed

- 一句话一条。

### Upgrade

```bash
dsh plugin --profile <profile> add dsh-usage-bar@X.Y.Z
```

（写清要求与安装后注意事项。）

### Known limitations

- 这一版没解决的问题。

</details>

## 简体中文

<details>
<summary>简体中文</summary>

### 亮点

（仅 Official Release 保留本节；与英文 Highlights 对应。）

### 新增

- 一句话一条。

### 变更

- 一句话一条。

### 修复

- 一句话一条。

### 升级

```bash
dsh plugin --profile <profile> add dsh-usage-bar@X.Y.Z
```

要求 DSH `>=0.2.0-rc.1`，安装后重启 DSH。

### 已知限制

- 这一版没解决的问题。

</details>

使用说明：

- 英文放在最前，用 `<details open>` 默认展开；其余语言各用 `<details>` 折叠；语言集合与 README 支持的语言一致。
- Official Release 在英文/中文各加「Highlights / 亮点」；Beta Release 不加。
- 英文小节名用 Addition，不用 Added。
- 首次发布写「首个版本」，不写上一版。
- 只写用户可感知的变更；测试、调试、内部流程不写进正文。
