# Official Release-v1.1.0 · 2026.12.13

dsh-usage-bar now targets DSH 0.3.0-rc.1, and the green zone ends at 30% by default.

## English

<details open>
<summary>English</summary>

### Highlights

- DSH 0.3.0-rc.1 support. `engines.dsh` is now `>=0.3.0-rc.1 <0.4.0-0`; the plugin loads on the new client runtime without other code changes.
- The green zone now covers 0–30% by default, so the bar turns white a little earlier than before. The threshold sliders still range over the same bounds, and a `tint.json` value you edited yourself is left untouched.

### Changed

- `engines.dsh` moved from `>=0.2.0-rc.1` to `>=0.3.0-rc.1 <0.4.0-0`. On DSH 0.2.x the plugin now reports a version mismatch; stay on R-v1.0.0 there.
- Default `green` threshold is 30 instead of 40. New installs and "Reset to defaults" pick up 30%.
- The README, DETAIL notes and release template now state the 30% green zone and the new DSH requirement.

### Fixed

- Nothing functional; this release is the compatibility and default-threshold update.

### Upgrade

```bash
dsh plugin --profile <profile> add dsh-usage-bar@1.1.0
```

Restart DSH after upgrading. If you had set a custom `green` value in `tint.json`, it stays as-is.

### Known limitations

- Verified against DSH 0.3.0-rc.1 only; DSH 0.2.x users must stay on R-v1.0.0.
- The 0.3.0 client renders slot content inside extra wrapper layers; the plugin was rechecked on-device for header, sidebar and Configure card placement.

</details>

---

## 简体中文

<details>
<summary>简体中文</summary>

### 亮点

- 适配 DSH 0.3.0-rc.1：`engines.dsh` 改为 `>=0.3.0-rc.1 <0.4.0-0`，插件在新客户端运行时下无需其它代码改动即可加载。
- 绿色区域默认改为 0–30%，进度条比之前稍早变成白色；阈值滑块范围不变，你在 `tint.json` 里手改过的值不受影响。

### 变更

- `engines.dsh` 从 `>=0.2.0-rc.1` 改为 `>=0.3.0-rc.1 <0.4.0-0`；在 DSH 0.2.x 上会提示版本不兼容，请停留在 R-v1.0.0。
- `green` 默认值从 40 改为 30，新装与「恢复默认设置」都会用 30%。
- README、DETAIL 与发布说明模板同步为 30% 绿区起点和新的 DSH 版本要求。

### 修复

- 本次没有功能性修复；这一版是兼容性与默认阈值更新。

### 升级

```bash
dsh plugin --profile <profile> add dsh-usage-bar@1.1.0
```

升级后重启 DSH。`tint.json` 里手改过的 `green` 值会保留。

### 已知限制

- 只在 DSH 0.3.0-rc.1 上验证；DSH 0.2.x 用户请继续使用 R-v1.0.0。
- 0.3.0 客户端会在 slot 内容外套额外包裹层，顶栏、侧栏与配置卡的位置需实机复核。

</details>
