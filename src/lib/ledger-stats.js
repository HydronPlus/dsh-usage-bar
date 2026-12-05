/**
 * 从 dsh-cost-meter 的本地账本取「按会话累计输入 token」。
 *
 * 为什么需要它：billion-context 的 /__bili/stats 只保留它见过的会话，
 * 老对话（或本次进程没触发过请求的对话）查不到 → 进度条只能显示 --。
 * cost-meter 的账本按天持久化，覆盖了历史会话，正好补这个缺口。
 *
 * 账本结构（实测）：
 *   { days: { '2026-11-27': { input, cacheRead, calls, sessions: [
 *       { id, at, input, output, cacheRead, cacheWrite, calls, cost, title }
 *   ] } } }
 *
 * 口径：input 是未命中缓存的输入，cacheRead 是命中缓存的输入，
 * 两者之和 ≈ 每轮 prompt_tokens 累加，即「累计计费输入 token」。
 */

import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const LEDGER_PATH = join(homedir(), '.dsh', 'storages', 'cost-meter', 'ledger.json')

/** 账本变更不频繁，缓存几秒即可，避免每次轮询都读 1MB JSON。 */
const CACHE_MS = 5_000

let cache = null
let cacheAt = 0
let cacheMtime = 0
let lastError = ''

/** 会话 id 归一化：去掉 session- 前缀，统一小写。 */
function normalizeId(id) {
  if (typeof id !== 'string') return ''
  const trimmed = id.trim().toLowerCase()
  return trimmed.startsWith('session-') ? trimmed.slice('session-'.length) : trimmed
}

async function readLedger() {
  const now = Date.now()
  if (cache && now - cacheAt < CACHE_MS) return cache

  try {
    const info = await stat(LEDGER_PATH)
    if (cache && info.mtimeMs === cacheMtime) {
      cacheAt = now
      return cache
    }

    const raw = await readFile(LEDGER_PATH, 'utf8')
    const parsed = JSON.parse(raw)
    const days = parsed && typeof parsed.days === 'object' ? parsed.days : null
    if (!days) throw new Error('ledger 缺少 days 字段')

    const byId = new Map()
    for (const day of Object.values(days)) {
      const rows = day && Array.isArray(day.sessions) ? day.sessions : []
      for (const row of rows) {
        const id = normalizeId(row && row.id)
        if (!id) continue
        const prev = byId.get(id) || {
          id: row.id,
          title: '',
          input: 0,
          cached: 0,
          output: 0,
          calls: 0,
          lastSeen: 0,
        }
        prev.input += Number(row.input) || 0
        prev.cached += Number(row.cacheRead) || 0
        prev.output += Number(row.output) || 0
        prev.calls += Number(row.calls) || 0
        if (Number(row.at) > prev.lastSeen) prev.lastSeen = Number(row.at)
        if (row.title) prev.title = String(row.title)
        byId.set(id, prev)
      }
    }

    cache = byId
    cacheAt = now
    cacheMtime = info.mtimeMs
    lastError = ''
    return cache
  } catch (err) {
    lastError = err && err.message ? String(err.message) : String(err)
    return null
  }
}

/**
 * 查一个会话的累计用量。
 * @param {string} sessionId 裸 uuid 或 session-<uuid>
 * @returns {Promise<null | {id: string, title: string, requests: number, inputTokens: number,
 *   cachedTokens: number, outputTokens: number, contextTokens: number, contextWindow: number,
 *   blocks: number, cacheHitPct: number|null, lastModel: string, lastSeen: number|null,
 *   source: string}>}
 */
export async function fetchLedgerSession(sessionId) {
  const want = normalizeId(sessionId)
  if (!want) return null
  const byId = await readLedger()
  if (!byId) return null
  const row = byId.get(want)
  if (!row) return null

  const inputTokens = row.input + row.cached
  return {
    id: row.id,
    title: row.title,
    requests: row.calls,
    inputTokens,
    cachedTokens: row.cached,
    outputTokens: row.output,
    contextTokens: 0,
    contextWindow: 0,
    blocks: 0,
    cacheHitPct: inputTokens > 0 ? (row.cached / inputTokens) * 100 : null,
    lastModel: '',
    lastSeen: row.lastSeen || null,
    source: 'cost-meter-ledger',
  }
}

/**
 * 全量导出账本里的会话摘要（左侧栏着色要用所有会话，不只是当前一个）。
 * @returns {Promise<Map<string, object>>} normalize 后的 id -> 摘要
 */
export async function fetchAllLedgerSessions() {
  const byId = await readLedger()
  const out = new Map()
  if (!byId) return out
  for (const [id, row] of byId) {
    const inputTokens = (Number(row.input) || 0) + (Number(row.cached) || 0)
    out.set(id, {
      id: row.id,
      title: row.title || '',
      requests: row.calls || 0,
      inputTokens,
      cachedTokens: row.cached || 0,
      outputTokens: row.output || 0,
      contextTokens: 0,
      contextWindow: 0,
      blocks: 0,
      cacheHitPct: inputTokens > 0 ? ((row.cached || 0) / inputTokens) * 100 : null,
      lastModel: '',
      lastSeen: row.lastSeen || null,
      source: 'cost-meter-ledger',
    })
  }
  return out
}

/** 账本里一共有多少个会话（诊断用）。 */
export async function ledgerSessionCount() {
  const byId = await readLedger()
  return byId ? byId.size : 0
}

/** 最近一次读取失败的原因，便于在错误信息里带上。 */
export function ledgerLastError() {
  return lastError
}
