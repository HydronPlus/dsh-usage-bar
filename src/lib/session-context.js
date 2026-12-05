/**
 * 从 DSH 的会话文件里读「当前上下文长度」。
 *
 * 每个会话落盘为 <home>/.dsh/sessions/<workspace>/<id>/session.v4.jsonl.zstd，
 * 内容是 zstd 帧拼接的 JSONL 事件流。其中：
 *   - assistant/message 事件带 data.usage = {inputTokens, cacheReadTokens, cacheWriteTokens, ...}
 *     → 三项之和就是该轮请求的 prompt token 数，也就是当时的上下文长度；
 *   - request/context 事件带 contextWindow（只在会话开头写一次，尾部通常读不到）。
 *
 * 所以取「最后一个 usage」当上下文长度，窗口大小用默认 1048576
 * （DSH 对 deepseek-flash 写死的值，与 billion-context 报的一致）。
 *
 * 只读文件尾部 64KB 并逐个 zstd 帧解压，避免整份文件（最大十几 MB）解压。
 */
import { closeSync, openSync, readSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const SESSIONS_ROOT = join(homedir(), '.dsh', 'sessions')
const TAIL_BYTES = 64 * 1024
const DEFAULT_WINDOW = 1048576
const INDEX_TTL_MS = 60_000
const RESULT_TTL_MS = 30_000
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

/** normalize 后的会话 id -> 会话文件绝对路径。 */
let indexCache = { at: 0, map: new Map() }
/** normalize 后的会话 id -> {at, value}。 */
const resultCache = new Map()

function normalizeId(id) {
  return String(id || '')
    .trim()
    .toLowerCase()
    .replace(/^session-/, '')
}

function buildIndex() {
  const map = new Map()
  let workspaces = []
  try {
    workspaces = readdirSync(SESSIONS_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  } catch {
    return map
  }
  for (const workspace of workspaces) {
    const workspacePath = join(SESSIONS_ROOT, workspace)
    let sessions = []
    try {
      sessions = readdirSync(workspacePath, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    } catch {
      continue
    }
    for (const session of sessions) {
      const key = normalizeId(session.name)
      if (!key) continue
      map.set(key, join(workspacePath, session.name, 'session.v4.jsonl.zstd'))
    }
  }
  return map
}

function sessionIndex() {
  if (Date.now() - indexCache.at < INDEX_TTL_MS) return indexCache.map
  indexCache = { at: Date.now(), map: buildIndex() }
  return indexCache.map
}

function readTail(file) {
  const size = statSync(file).size
  const start = Math.max(0, size - TAIL_BYTES)
  const length = size - start
  const buffer = Buffer.alloc(length)
  const fd = openSync(file, 'r')
  try {
    readSync(fd, buffer, 0, length, start)
  } finally {
    closeSync(fd)
  }
  return buffer
}

/**
 * 逐个 magic 位置解压，返回每帧的压缩字节范围与文本行。
 * 容忍被尾部边界截断的帧；坏帧跳过，不影响其他帧。
 */
export function decodeFrames(buffer) {
  const frames = []
  let at = buffer.indexOf(MAGIC)
  while (at >= 0) {
    const next = buffer.indexOf(MAGIC, at + 4)
    const end = next >= 0 ? next : buffer.length
    try {
      const text = zstdDecompressSync(buffer.subarray(at, end)).toString('utf8')
      const lines = text.split('\n').filter((line) => line.trim())
      frames.push({ at, bytes: end - at, lines })
    } catch {
      // 帧不完整，跳过
    }
    at = next
  }
  return frames
}

function decodeLines(buffer) {
  const lines = []
  for (const frame of decodeFrames(buffer)) lines.push(...frame.lines)
  return lines
}

function readUsage(file) {
  let usage = null
  for (const line of decodeLines(readTail(file))) {
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (event.type === 'assistant/message' && event.data && event.data.usage) usage = event.data.usage
  }
  if (!usage) return null
  const used =
    (Number(usage.inputTokens) || 0) +
    (Number(usage.cacheReadTokens) || 0) +
    (Number(usage.cacheWriteTokens) || 0)
  if (used <= 0) return null
  return {
    used,
    window: DEFAULT_WINDOW,
    pct: (used / DEFAULT_WINDOW) * 100,
  }
}

/** 按会话 id 找会话日志文件；找不到返回 null。 */
export function findSessionFile(sessionId) {
  const key = normalizeId(sessionId)
  if (!key) return null
  return sessionIndex().get(key) || null
}

/**
 * 单个会话的上下文占用。
 * @returns {{used:number, window:number, pct:number}|null}
 */
export function fetchSessionContext(sessionId) {
  const key = normalizeId(sessionId)
  if (!key) return null
  const cached = resultCache.get(key)
  if (cached && Date.now() - cached.at < RESULT_TTL_MS) return cached.value
  const file = sessionIndex().get(key)
  if (!file) return null
  let value = null
  try {
    value = readUsage(file)
  } catch {
    value = null
  }
  resultCache.set(key, { at: Date.now(), value })
  return value
}

/**
 * 批量取多个会话的上下文占用，只返回能算出来的项。
 * @returns {Record<string, {used:number, window:number, pct:number}>}
 */
export function fetchSessionContexts(sessionIds) {
  const out = {}
  const seen = new Set()
  for (const raw of sessionIds || []) {
    const key = normalizeId(raw)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const value = fetchSessionContext(key)
    if (value) out[key] = value
  }
  return out
}

export function sessionContextIndexSize() {
  return sessionIndex().size
}
