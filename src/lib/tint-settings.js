/**
 * 「tint.json」的默认值与归一化规则。
 *
 * 宿主（src/index.js）读取配置、冒烟测试（tests/smoke.mjs）校验边界都共用这份
 * 逻辑，避免两边各写一套，出现「测试说合法、宿主说非法」的分叉。
 *
 * 配置分两类：
 * - 外观与行为开关（本文件负责）：进度条、token 显示、轮询、进度条窗口、进度条长度、绿区终点与阈值、
 *   侧栏着色、标记停用按钮；这些都可以在插件详情页的「配置」卡里改。
 * - 颜色（warnColor / dangerColor）：沿用 tint.json 手改的方式，配置卡不编辑，
 *   这里只做兜底校验。
 */

/** 进度条窗口的可选值（token 数）。 */
export const TINT_WINDOW_MIN = 50 * 1000 * 1000
export const TINT_WINDOW_MAX = 1000 * 1000 * 1000

/** 阈值与绿区终点的合法区间（百分比）。 */
export const TINT_WARN_MIN = 10
export const TINT_WARN_MAX = 95

/** 绿区终点必须比 warn 小至少 5 个百分点。 */
export const TINT_GREEN_MIN = 10
export const TINT_GREEN_MAX = 60
export const TINT_GREEN_GAP = 5

/** 进度条长度的合法区间（像素）。 */
export const TINT_BAR_MIN = 120
export const TINT_BAR_MAX = 400

/** 轮询间隔的候选值（毫秒），与配置卡下拉项一一对应。 */
export const POLL_MS_VALUES = Object.freeze([2000, 4000, 6000, 10000])

/** 「tint.json」缺省值；字段缺失或非法时逐项回退到这里。 */
export const TINT_DEFAULT = Object.freeze({
  warn: 60,
  danger: 80,
  green: 40,
  window: 500 * 1000 * 1000,
  barLength: 180,
  warnColor: '#e6a700',
  dangerColor: '#e5534b',
  showBar: true,
  showTokens: 'both',
  pollMs: 4000,
  tintSidebar: true,
  showDisable: true,
  colorHint: true,
  handoffEnabled: true,
  promptCustomEnabled: false,
  handoffOldAction: 'mark',
  handoffOldPrompt: '',
  handoffNewPrompt: '',
  sourceContext: true,
  sourceCostMeter: true,
})

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value)
}

function isPollMs(value) {
  return POLL_MS_VALUES.includes(value)
}

function isColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

/**
 * 把任意来源的配置对象归一化成完整、合法的配置。
 *
 * - warn/danger 必须同时满足「整数、warn ≥ 10、warn ≤ 95、danger > warn、
 *   danger ≤ 100」，否则一起回退默认（和旧 readTintConfig 的规则一致）。
 * - window 必须落在 50M–1000M 的整数；barLength 必须落在 120–400 像素。
 * - green 必须落在 10–60%，且比 warn 小至少 5 个百分点。
 * - 颜色必须是 #rrggbb。
 * - 四个开关必须是布尔；pollMs 必须是候选值之一；任何一项不合法单独回退，
 *   不影响其它字段。
 *
 * @param {unknown} raw 读盘结果或请求体
 * @returns {{ warn: number, danger: number, window: number, warnColor: string,
 *   dangerColor: string, showBar: boolean, showTokens: boolean,
 *   pollMs: number, tintSidebar: boolean, showDisable: boolean }}
 */
export function normalizeTintConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}

  const warn = isInt(input.warn) ? input.warn : null
  const danger = isInt(input.danger) ? input.danger : null
  const thresholdsOk =
    warn !== null &&
    danger !== null &&
    warn >= TINT_WARN_MIN &&
    warn <= TINT_WARN_MAX &&
    danger > warn &&
    danger <= 100

  const effectiveWarn = thresholdsOk ? warn : TINT_DEFAULT.warn
  const greenOk =
    isInt(input.green) &&
    input.green >= TINT_GREEN_MIN &&
    input.green <= TINT_GREEN_MAX &&
    input.green <= effectiveWarn - TINT_GREEN_GAP

  return {
    warn: thresholdsOk ? warn : TINT_DEFAULT.warn,
    danger: thresholdsOk ? danger : TINT_DEFAULT.danger,
    green: greenOk ? input.green : TINT_DEFAULT.green,
    barLength:
      isInt(input.barLength) && input.barLength >= TINT_BAR_MIN && input.barLength <= TINT_BAR_MAX
        ? input.barLength
        : TINT_DEFAULT.barLength,
    window:
      isInt(input.window) && input.window >= TINT_WINDOW_MIN && input.window <= TINT_WINDOW_MAX
        ? input.window
        : TINT_DEFAULT.window,
    warnColor: isColor(input.warnColor) ? input.warnColor : TINT_DEFAULT.warnColor,
    dangerColor: isColor(input.dangerColor) ? input.dangerColor : TINT_DEFAULT.dangerColor,
    showBar: typeof input.showBar === 'boolean' ? input.showBar : TINT_DEFAULT.showBar,
    showTokens:
      input.showTokens === 'both' || input.showTokens === 'tokens' || input.showTokens === 'percent'
        ? input.showTokens
        : TINT_DEFAULT.showTokens,
    pollMs: isPollMs(input.pollMs) ? input.pollMs : TINT_DEFAULT.pollMs,
    tintSidebar:
      typeof input.tintSidebar === 'boolean' ? input.tintSidebar : TINT_DEFAULT.tintSidebar,
    showDisable:
      typeof input.showDisable === 'boolean' ? input.showDisable : TINT_DEFAULT.showDisable,
    colorHint: typeof input.colorHint === 'boolean' ? input.colorHint : TINT_DEFAULT.colorHint,
    handoffEnabled:
      typeof input.handoffEnabled === 'boolean' ? input.handoffEnabled : TINT_DEFAULT.handoffEnabled,
    promptCustomEnabled:
      typeof input.promptCustomEnabled === 'boolean'
        ? input.promptCustomEnabled
        : TINT_DEFAULT.promptCustomEnabled,
    handoffOldAction:
      input.handoffOldAction === 'none' || input.handoffOldAction === 'archive' || input.handoffOldAction === 'mark'
        ? input.handoffOldAction
        : TINT_DEFAULT.handoffOldAction,
    handoffOldPrompt:
      typeof input.handoffOldPrompt === 'string' ? input.handoffOldPrompt.slice(0, 4000) : TINT_DEFAULT.handoffOldPrompt,
    handoffNewPrompt:
      typeof input.handoffNewPrompt === 'string' ? input.handoffNewPrompt.slice(0, 4000) : TINT_DEFAULT.handoffNewPrompt,
    sourceContext:
      typeof input.sourceContext === 'boolean' ? input.sourceContext : TINT_DEFAULT.sourceContext,
    sourceCostMeter:
      typeof input.sourceCostMeter === 'boolean' ? input.sourceCostMeter : TINT_DEFAULT.sourceCostMeter,
  }
}

/** 只取配置卡能编辑的字段，写文件时保留颜色等其它字段。 */
export function toPatch(config) {
  const normalized = normalizeTintConfig(config)
  return {
    showBar: normalized.showBar,
    showTokens: normalized.showTokens,
    pollMs: normalized.pollMs,
    window: normalized.window,
    warn: normalized.warn,
    danger: normalized.danger,
    green: normalized.green,
    barLength: normalized.barLength,
    tintSidebar: normalized.tintSidebar,
    showDisable: normalized.showDisable,
    colorHint: normalized.colorHint,
    handoffEnabled: normalized.handoffEnabled,
    promptCustomEnabled: normalized.promptCustomEnabled,
    handoffOldAction: normalized.handoffOldAction,
    handoffOldPrompt: normalized.handoffOldPrompt,
    handoffNewPrompt: normalized.handoffNewPrompt,
    sourceContext: normalized.sourceContext,
    sourceCostMeter: normalized.sourceCostMeter,
  }
}

/**
 * 校验配置卡提交的补丁（只允许 10 个可编辑字段），返回合并后的完整配置。
 *
 * 不做静默回退：配置卡是人在改，非法值应该报错让人看见，而不是悄悄改回默认。
 * 返回 { ok: true, config } 或 { ok: false, error }。
 *
 * @param {unknown} raw 请求体
 * @param {{ warn: number, danger: number, window: number, warnColor: string,
 *   dangerColor: string, showBar: boolean, showTokens: boolean,
 *   pollMs: number, tintSidebar: boolean, showDisable: boolean }} base 当前磁盘配置
 */
export function validatePatch(raw, base) {
  const current = normalizeTintConfig(base)
  if (!raw || typeof raw !== 'object') return { ok: false, error: '请求体必须是 JSON 对象' }
  const input = raw

  if (typeof input.showBar !== 'boolean') return { ok: false, error: 'showBar 必须是布尔值' }
  if (input.showTokens !== 'both' && input.showTokens !== 'tokens' && input.showTokens !== 'percent') {
    return { ok: false, error: 'showTokens 只能是 both / tokens / percent' }
  }
  if (!isPollMs(input.pollMs)) {
    return { ok: false, error: `pollMs 只能是 ${POLL_MS_VALUES.join(' / ')}` }
  }
  if (
    !isInt(input.window) ||
    input.window < TINT_WINDOW_MIN ||
    input.window > TINT_WINDOW_MAX
  ) {
    return { ok: false, error: 'window 必须是 50M–1000M 之间的整数 token 数' }
  }
  if (!isInt(input.warn) || input.warn < TINT_WARN_MIN || input.warn > TINT_WARN_MAX) {
    return { ok: false, error: 'warn 必须是 10–95 之间的整数' }
  }
  if (
    !isInt(input.green) ||
    input.green < TINT_GREEN_MIN ||
    input.green > TINT_GREEN_MAX ||
    input.green > input.warn - TINT_GREEN_GAP
  ) {
    return { ok: false, error: 'green 必须是 10–60 之间、且比 warn 小至少 5 的整数' }
  }
  if (!isInt(input.danger) || input.danger <= input.warn || input.danger > 100) {
    return { ok: false, error: 'danger 必须是大于 warn、且不超过 100 的整数' }
  }
  if (!isInt(input.barLength) || input.barLength < TINT_BAR_MIN || input.barLength > TINT_BAR_MAX) {
    return { ok: false, error: 'barLength 必须是 120–400 之间的整数像素值' }
  }
  if (typeof input.tintSidebar !== 'boolean') {
    return { ok: false, error: 'tintSidebar 必须是布尔值' }
  }
  if (typeof input.showDisable !== 'boolean') {
    return { ok: false, error: 'showDisable 必须是布尔值' }
  }
  for (const key of ['colorHint', 'handoffEnabled', 'promptCustomEnabled', 'sourceContext', 'sourceCostMeter']) {
    if (typeof input[key] !== 'boolean') return { ok: false, error: key + ' 必须是布尔值' }
  }
  if (
    input.handoffOldAction !== 'none' &&
    input.handoffOldAction !== 'mark' &&
    input.handoffOldAction !== 'archive'
  ) {
    return { ok: false, error: 'handoffOldAction 只能是 none / mark / archive' }
  }
  for (const key of ['handoffOldPrompt', 'handoffNewPrompt']) {
    if (typeof input[key] !== 'string' || input[key].length > 4000) {
      return { ok: false, error: key + ' 必须是 4000 字以内的字符串' }
    }
  }

  return {
    ok: true,
    config: {
      ...current,
      showBar: input.showBar,
      showTokens: input.showTokens,
      pollMs: input.pollMs,
      window: input.window,
      warn: input.warn,
      danger: input.danger,
      green: input.green,
      barLength: input.barLength,
      tintSidebar: input.tintSidebar,
      showDisable: input.showDisable,
      colorHint: input.colorHint,
      handoffEnabled: input.handoffEnabled,
      promptCustomEnabled: input.promptCustomEnabled,
      handoffOldAction: input.handoffOldAction,
      handoffOldPrompt: input.handoffOldPrompt,
      handoffNewPrompt: input.handoffNewPrompt,
      sourceContext: input.sourceContext,
      sourceCostMeter: input.sourceCostMeter,
    },
  }
}

