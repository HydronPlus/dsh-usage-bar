/**
 * ContextMeter — host 半边。
 *
 * 职责：
 *   1. 在 DSH Web 服务上注册同源只读路由 `/context-meter/stats`，
 *      汇总「本会话累计计费输入 token」返回给浏览器端；
 *   2. 注册 `/handoff` 与 `/handoff-file` 两个命令，把交接请求放进内存队列，
 *      由浏览器端的进度条组件取走后执行（新建会话、改名只能由客户端做）。
 *
 * 两个数据源：
 *   1. dsh-cost-meter 的账本（~/.dsh/storages/cost-meter/ledger.json）
 *      —— 持久化、覆盖历史会话，是主力来源；
 *   2. billion-context 的 18787 端口 /__bili/stats
 *      —— 只有它本次进程见过的会话，但带窗口占用/折叠块等实时信息，做补充。
 *
 * 浏览器端直连 18787 会被 CORS 拦住，所以必须由 host 中转。
 */

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { fetchBiliStats } from './lib/bili-stats.js'
import { fetchAllLedgerSessions, fetchLedgerSession, ledgerLastError } from './lib/ledger-stats.js'
import { fetchSessionContexts } from './lib/session-context.js'

export const name = 'context-meter'

const ROUTE_PATH = '/context-meter/stats'
/** 全局 AGENTS 的真实路径，交给浏览器端拼交接引导词，避免在 client 里写死用户名。 */
const GLOBAL_AGENTS_FILE = join(homedir(), '.dsh', 'AGENTS.md')
const HANDOFF_PATH = '/context-meter/handoff'
/** 左侧栏着色用：批量返回多个会话的上下文占用率。 */
const CONTEXTS_PATH = '/context-meter/contexts'
/** 浏览器端把 DOM 探测结果写到这里，方便在没有 devtools 时排查渲染问题。 */
const DEBUG_PATH = '/context-meter/debug'
const DEBUG_FILE = fileURLToPath(new URL('../debug.log', import.meta.url))

/**
 * 左侧栏着色的阈值配置。
 * 放在项目目录的 tint.json 里，改文件后 5 秒内浏览器端就会重新拉到，不需要重启 DSH。
 * 默认值就是需求里的 60% / 80%。
 */
const TINT_PATH = '/context-meter/tint'
const TINT_FILE = fileURLToPath(new URL('../tint.json', import.meta.url))
const TINT_DEFAULT = { warn: 60, danger: 80, window: 500000000 }

// 「标记停用」状态：只是给人看的标记，不碰会话内容。
// 存成项目目录下的 disabled.json，重启 DSH 也不丢；
// 放在 host 端是为了让 /handoff 命令也能顺手把原对话标记为停用。
const DISABLED_PATH = '/context-meter/disabled'
const DISABLED_FILE = fileURLToPath(new URL('../disabled.json', import.meta.url))

function readDisabledIds() {
  try {
    const raw = readFileSync(DISABLED_FILE, 'utf8')
    const data = JSON.parse(raw)
    if (!data || typeof data.ids !== 'object' || !data.ids) return {}
    return data.ids
  } catch {
    return {}
  }
}

function writeDisabledIds(ids) {
  try {
    writeFileSync(DISABLED_FILE, JSON.stringify({ ids }, null, 2) + '\n', 'utf8')
  } catch {
    // 写盘失败不影响内存里的路由结果
  }
}

function readTintConfig() {
  try {
    const raw = readFileSync(TINT_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback)
    return {
      warn: num(parsed.warn, TINT_DEFAULT.warn),
      danger: num(parsed.danger, TINT_DEFAULT.danger),
      window: num(parsed.window, TINT_DEFAULT.window),
      source: 'tint.json',
    }
  } catch {
    return { ...TINT_DEFAULT, source: 'default' }
  }
}

/** 待浏览器端执行的交接请求：sessionId -> 请求数组（先进先出）。 */
const pendingHandoffs = new Map()

/** 统一会话 id：去掉 billion-context 的 session- 前缀并小写。 */
const normId = (id) => String(id || '').trim().toLowerCase().replace(/^session-/, '')

/** 只保留客户端需要的字段，避免把整个 stats 表传给页面。 */
function pickSession(entry) {
  return {
    id: entry.id,
    title: entry.title || entry.label || '',
    requests: entry.requests ?? 0,
    inputTokens: entry.inputTokens ?? 0,
    cachedTokens: entry.cachedTokens ?? 0,
    outputTokens: entry.outputTokens ?? 0,
    contextTokens: entry.contextTokens ?? 0,
    contextWindow: entry.contextWindow ?? 0,
    blocks: entry.blocks ?? 0,
    cacheHitPct: entry.cacheHitPct ?? null,
    lastModel: entry.lastModel || '',
    lastSeen: entry.lastSeen ?? null,
    source: entry.source || 'billion-context',
  }
}

/**
 * 合并两个来源：累计值取较大者（两个来源都只是下界），
 * 实时信息优先用 billion-context。
 */
function mergeSession(ledger, bili) {
  const base = bili || ledger
  if (!base) return null
  const sources = []
  if (ledger) sources.push('cost-meter-ledger')
  if (bili) sources.push('billion-context')
  return {
    ...base,
    title: base.title || (ledger && ledger.title) || '',
    requests: Math.max(Number(ledger?.requests) || 0, Number(bili?.requests) || 0),
    inputTokens: Math.max(Number(ledger?.inputTokens) || 0, Number(bili?.inputTokens) || 0),
    cachedTokens: Math.max(Number(ledger?.cachedTokens) || 0, Number(bili?.cachedTokens) || 0),
    outputTokens: Math.max(Number(ledger?.outputTokens) || 0, Number(bili?.outputTokens) || 0),
    source: sources.join('+'),
  }
}

function json(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/**
 * 命令 handler：只登记请求并立刻返回。
 * 真正的「让模型写文件 / 新建对话 / 改名」由浏览器端完成，
 * 因为新建会话与改标题只有客户端服务能调。
 */
function enqueueHandoff(invocation, kind) {
  const sessionId = String(invocation?.agent?.id || '')
  if (!sessionId) {
    return { kind: 'error', text: '拿不到当前会话 id，无法登记交接请求。' }
  }
  const queue = pendingHandoffs.get(sessionId) || []
  queue.push({ kind, at: Date.now() })
  pendingHandoffs.set(sessionId, queue)

  // 交接之后原对话就「交出去了」，顺手标记为停用，方便在侧栏一眼认出来。
  try {
    const ids = readDisabledIds()
    ids[normId(sessionId)] = { at: Date.now(), by: 'handoff' }
    writeDisabledIds(ids)
  } catch {
    // 标记失败不影响交接本身
  }

  return {
    kind: 'success',
    text:
      kind === 'full'
        ? '已登记：生成交接文件 → 新建「原名 #N」对话 → 在新对话里读取 AGENTS 与交接文件。交接文件的完整路径会在写完后给出。'
        : '已登记：生成本次对话的工作交接文件。写完后会给出完整路径。',
  }
}

export function apply(ctx) {
  ctx.inject(['commands'], (cmdCtx) => {
    cmdCtx.effect(
      () =>
        cmdCtx.commands.register({
          name: 'handoff',
          description: '交接并新开对话：生成交接文件，新建「原名 #N」对话并在其中读取交接文件',
          handler: (invocation) => enqueueHandoff(invocation, 'full'),
        }),
      'context-meter: handoff command',
    )
    cmdCtx.effect(
      () =>
        cmdCtx.commands.register({
          name: 'handoff-file',
          description: '只生成交接文件（不改动对话）',
          handler: (invocation) => enqueueHandoff(invocation, 'file'),
        }),
      'context-meter: handoff-file command',
    )
  })

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: ROUTE_PATH,
          handler: async (req, res) => {
            if (req.method !== 'GET') {
              res.writeHead(405, { allow: 'GET' })
              res.end()
              return
            }

            let wantId = ''
            try {
              const url = new URL(req.url || ROUTE_PATH, 'http://localhost')
              wantId = url.searchParams.get('sessionId') || ''
            } catch {
              // 查询串异常时按「返回全部摘要」处理
            }

            const [ledger, stats] = await Promise.all([
              wantId ? fetchLedgerSession(wantId).catch(() => null) : Promise.resolve(null),
              fetchBiliStats().catch(() => null),
            ])

            const all =
              stats && Array.isArray(stats.sessions) ? stats.sessions.map(pickSession) : []
            // billion-context 的会话 id 形如 session-<uuid>，两端都接受
            const biliMatch = wantId
              ? all.find((s) => s.id === wantId || s.id === 'session-' + wantId) || null
              : null

            // 不带 sessionId（左侧栏要全量）时，把账本里所有会话也并进来，
            // 否则老对话在 billion-context 里查不到，侧栏永远是 0%。
            let visible = all
            if (!wantId) {
              const ledgerAll = await fetchAllLedgerSessions().catch(() => new Map())
              if (ledgerAll && ledgerAll.size > 0) {
                const merged = new Map()
                for (const item of all) merged.set(normId(item.id), item)
                for (const [id, entry] of ledgerAll) {
                  merged.set(id, mergeSession(entry, merged.get(id) || null))
                }
                visible = [...merged.values()]
              }
            }

            const session = mergeSession(ledger, biliMatch)
            const biliUp = Boolean(stats && Array.isArray(stats.sessions))
            const ledgerReadable = !ledgerLastError()
            const available = biliUp || ledgerReadable

            if (!session) {
              json(res, 200, {
                ok: available,
                error: available ? null : '统计来源不可用（billion-context 未运行，cost-meter 账本不可读）',
                sessions: visible,
                session: null,
                paths: { globalAgents: GLOBAL_AGENTS_FILE },
                sources: biliUp ? ['billion-context'] : [],
                ledgerError: ledgerLastError() || null,
                fetchedAt: Date.now(),
              })
              return
            }

            json(res, 200, {
              ok: true,
              sessions: visible,
              session,
              paths: { globalAgents: GLOBAL_AGENTS_FILE },
              sources: session.source ? session.source.split('+') : [],
              ledgerError: ledgerLastError() || null,
              fetchedAt: Date.now(),
            })
          },
        }),
      'context-meter: stats route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_PATH,
          handler: (req, res) => {
            if (req.method !== 'GET') {
              res.writeHead(405, { allow: 'GET' })
              res.end()
              return
            }
            let sessionId = ''
            try {
              const url = new URL(req.url || HANDOFF_PATH, 'http://localhost')
              sessionId = url.searchParams.get('sessionId') || ''
            } catch {
              // 查询串异常时按空会话处理
            }
            const queue = sessionId ? pendingHandoffs.get(sessionId) || [] : []
            if (sessionId && queue.length > 0) pendingHandoffs.delete(sessionId)
            json(res, 200, { ok: true, sessionId, requests: queue })
          },
        }),
      'context-meter: handoff route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: CONTEXTS_PATH,
          handler: (req, res) => {
            if (req.method !== 'GET') {
              res.writeHead(405, { allow: 'GET' })
              res.end()
              return
            }
            let ids = []
            try {
              const url = new URL(req.url || CONTEXTS_PATH, 'http://localhost')
              ids = (url.searchParams.get('ids') || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 60)
            } catch {
              // 查询串异常时按空列表处理
            }
            json(res, 200, { ok: true, items: fetchSessionContexts(ids) })
          },
        }),
      'context-meter: contexts route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: DEBUG_PATH,
          handler: async (req, res) => {
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'POST' })
              res.end()
              return
            }
            let raw = ''
            try {
              const chunks = []
              let size = 0
              for await (const chunk of req) {
                size += chunk.length
                if (size > 128 * 1024) break
                chunks.push(chunk)
              }
              raw = Buffer.concat(chunks).toString('utf8')
            } catch {
              raw = ''
            }
            try {
              appendFileSync(DEBUG_FILE, '[' + new Date().toISOString() + '] ' + raw + '\n')
            } catch {
              // 写日志失败不影响主流程
            }
            json(res, 200, { ok: true })
          },
        }),
      'context-meter: debug route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: TINT_PATH,
          handler: (req, res) => {
            if (req.method !== 'GET') {
              res.writeHead(405, { allow: 'GET' })
              res.end()
              return
            }
            json(res, 200, { ok: true, ...readTintConfig() })
          },
        }),
      'context-meter: tint route',
    )

    // 「标记停用」的读写口。GET 拿全量标记，POST 切换单个会话。
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: DISABLED_PATH,
          handler: async (req, res) => {
            if (req.method === 'GET') {
              json(res, 200, { ok: true, ids: Object.keys(readDisabledIds()) })
              return
            }
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'GET, POST' })
              res.end()
              return
            }

            let body = null
            try {
              const chunks = []
              let size = 0
              for await (const chunk of req) {
                size += chunk.length
                if (size > 16 * 1024) break
                chunks.push(chunk)
              }
              body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            } catch {
              body = null
            }

            const id = body && normId(body.id)
            if (!id) {
              json(res, 400, { ok: false, error: '缺少有效的会话 id' })
              return
            }

            const ids = readDisabledIds()
            if (body.disabled) ids[id] = { at: Date.now(), by: 'user' }
            else delete ids[id]
            writeDisabledIds(ids)
            json(res, 200, { ok: true, ids: Object.keys(ids) })
          },
        }),
      'context-meter: disabled route',
    )
  })
}
