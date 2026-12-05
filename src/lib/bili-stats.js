/**
 * 从 billion-context 的本地 HTTP 服务取会话统计。
 *
 * 端口：billion-context 默认从 18787 起绑定（ZONE_PORT_BASE），
 * 若被占用会顺延，所以这里做一次小范围探测并缓存命中的端口。
 */

const PORT_START = 18787
const PORT_COUNT = 10
const PROBE_TIMEOUT_MS = 1200
const PORT_CACHE_MS = 30_000
const DATA_CACHE_MS = 2_500

let cachedPort = 0
let portCheckedAt = 0
let dataCache = null
let dataAt = 0

async function probe(port) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    const res = await fetch(`http://127.0.0.1:${port}/__bili/stats`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
    if (!res.ok) return null
    const body = await res.json()
    if (!body || !Array.isArray(body.sessions)) return null
    return body
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * @returns {Promise<{sessions: Array<Record<string, unknown>>} | null>}
 */
export async function fetchBiliStats() {
  const now = Date.now()
  if (dataCache && now - dataAt < DATA_CACHE_MS) return dataCache

  // 先试上次命中的端口
  if (cachedPort && now - portCheckedAt < PORT_CACHE_MS) {
    const hit = await probe(cachedPort)
    if (hit) {
      dataCache = hit
      dataAt = now
      return hit
    }
  }

  for (let i = 0; i < PORT_COUNT; i += 1) {
    const port = PORT_START + i
    if (port === cachedPort && now - portCheckedAt < PORT_CACHE_MS) continue
    const hit = await probe(port)
    if (hit) {
      cachedPort = port
      portCheckedAt = now
      dataCache = hit
      dataAt = now
      return hit
    }
  }

  return null
}
