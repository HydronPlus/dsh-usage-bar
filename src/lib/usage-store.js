/**
 * 自采用量存储。
 *
 * 背景：顶栏原本只读 dsh-cost-meter 的账本和 billion-context 的 HTTP 接口。
 * 这两个插件都没装时，进度条只能显示空态。DSH 的 `session/event` 里，
 * `assistant/message` 事件自带 `data.usage`（inputTokens / outputTokens /
 * cacheReadTokens / cacheWriteTokens），和 cost-meter 记账用的是同一份数据。
 * 这里把它累加进本会话，并落盘到 ~/.dsh/storages/dsh-usage-bar/usage.json，
 * 作为不依赖第三方插件的兜底数据源。
 *
 * 口径与账本保持一致：对外仍用「累计计费输入 = input + cacheRead」，
 * output 只存不展示。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const STORE_VERSION = 1

export function defaultUsageFile() {
  return join(homedir(), '.dsh', 'storages', 'dsh-usage-bar', 'usage.json')
}

function finite(value) {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : 0
}

function emptyRecord() {
  return {
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    requests: 0,
    updatedAt: 0,
    firstSeenAt: 0,
    historyApplied: false,
  }
}

/**
 * 把一次 usage 累加进记录。纯函数，方便测试。
 * 缺失/非法字段按 0；只接受正数，避免异常值把累计拉低。
 */
export function foldUsage(record, usage, at = Date.now()) {
  const next = { ...emptyRecord(), ...(record || {}) }
  next.input += finite(usage && usage.inputTokens)
  next.cacheRead += finite(usage && usage.cacheReadTokens)
  next.cacheWrite += finite(usage && usage.cacheWriteTokens)
  next.output += finite(usage && usage.outputTokens)
  next.requests += 1
  next.updatedAt = Number.isFinite(at) ? at : Date.now()
  if (!next.firstSeenAt) next.firstSeenAt = next.updatedAt
  next.historyApplied = Boolean(next.historyApplied)
  return next
}

/** 与 cost-meter 账本一致的「累计计费输入」口径。 */
export function toInputTokens(record) {
  return finite(record && record.input) + finite(record && record.cacheRead)
}

/**
 * 建一个带防抖落盘的计数器：内存里按 sessionId 累加，flush 时整体写盘。
 * 写盘失败不会抛，只记录 lastError，查询照常返回内存值。
 */
export function createUsageStore(options = {}) {
  const file = options.file || defaultUsageFile()
  const flushMs = Number.isFinite(options.flushMs) ? Math.max(0, options.flushMs) : 500
  const sessions = new Map()
  let startedAt = 0
  let timer = null
  let lastError = null
  let loaded = false
  let dirty = false

  function load() {
    if (loaded) return
    loaded = true
    let storedStartedAt = 0
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      if (
        parsed &&
        parsed.version === STORE_VERSION &&
        parsed.sessions &&
        typeof parsed.sessions === 'object'
      ) {
        const stored = Number(parsed.startedAt)
        storedStartedAt = Number.isFinite(stored) && stored > 0 ? stored : 0
        for (const [id, raw] of Object.entries(parsed.sessions)) {
          if (!id || !raw || typeof raw !== 'object') continue
          sessions.set(id, {
            input: finite(raw.input),
            cacheRead: finite(raw.cacheRead),
            cacheWrite: finite(raw.cacheWrite),
            output: finite(raw.output),
            requests: Number.isSafeInteger(raw.requests) && raw.requests > 0 ? raw.requests : 0,
            updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
            firstSeenAt: Number.isFinite(raw.firstSeenAt) ? raw.firstSeenAt : 0,
            historyApplied: Boolean(raw.historyApplied),
          })
        }
      }
    } catch {
      // 文件不存在或损坏都从空开始，不阻塞插件加载
    }
    startedAt = storedStartedAt > 0 ? storedStartedAt : Date.now()
    if (!storedStartedAt) dirty = true
  }

  function snapshot() {
    const out = {}
    for (const [id, record] of sessions) out[id] = { ...record }
    return { version: STORE_VERSION, startedAt, sessions: out }
  }

  function flush() {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (!dirty) return true
    try {
      mkdirSync(dirname(file), { recursive: true })
      const tmp = file + '.tmp'
      writeFileSync(tmp, JSON.stringify(snapshot(), null, 2) + '\n', 'utf8')
      renameSync(tmp, file)
      dirty = false
      lastError = null
      return true
    } catch (error) {
      lastError = error
      return false
    }
  }

  function schedule() {
    if (flushMs <= 0) {
      flush()
      return
    }
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      flush()
    }, flushMs)
    timer.unref?.()
  }

  function fold(sessionId, usage) {
    const id = String(sessionId || '').trim()
    if (!id || !usage || typeof usage !== 'object') return null
    const record = foldUsage(sessions.get(id), usage)
    sessions.set(id, record)
    dirty = true
    schedule()
    return { ...record }
  }

  /**
   * 用历史扫描结果补基线：逐字段取较大值，避免覆盖装后新增的量。
   * 写入后 historyApplied 置 true，之后不再提示回填。
   */
  function setBaseline(sessionId, totals) {
    const id = String(sessionId || '').trim()
    if (!id || !totals || typeof totals !== 'object') return null
    const current = sessions.get(id) || emptyRecord()
    const now = Date.now()
    const merged = {
      input: Math.max(finite(current.input), finite(totals.input)),
      cacheRead: Math.max(finite(current.cacheRead), finite(totals.cacheRead)),
      cacheWrite: Math.max(finite(current.cacheWrite), finite(totals.cacheWrite)),
      output: Math.max(finite(current.output), finite(totals.output)),
      requests: Math.max(Number(current.requests) || 0, Number(totals.requests) || 0),
      updatedAt: now,
      firstSeenAt: current.firstSeenAt || now,
      historyApplied: true,
    }
    sessions.set(id, merged)
    dirty = true
    schedule()
    return { ...merged }
  }

  function get(sessionId) {
    const id = String(sessionId || '').trim()
    if (!id) return null
    const record = sessions.get(id)
    return record ? { ...record } : null
  }

  /** 兼容带/不带 `session-` 前缀的两种 id。 */
  function getByAny(ids) {
    const wanted = Array.isArray(ids) ? ids : [ids]
    for (const raw of wanted) {
      const direct = get(raw)
      if (direct) return direct
    }
    for (const raw of wanted) {
      const normalized = String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/^session-/, '')
      if (!normalized) continue
      for (const [id, record] of sessions) {
        if (id.toLowerCase().replace(/^session-/, '') === normalized) return { ...record }
      }
    }
    return null
  }

  function dispose() {
    flush()
  }

  return {
    file,
    load,
    fold,
    setBaseline,
    get,
    getByAny,
    flush,
    dispose,
    snapshot,
    size: () => sessions.size,
    startedAt: () => startedAt,
    lastError: () => lastError,
  }
}
