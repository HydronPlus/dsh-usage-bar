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

import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { fetchBiliStats } from './lib/bili-stats.js'
import { TINT_DEFAULT, normalizeTintConfig, validatePatch } from './lib/tint-settings.js'
import { fetchAllLedgerSessions, fetchLedgerSession, ledgerLastError } from './lib/ledger-stats.js'
import { readPlanState, setPlanTier } from './lib/plan-mode-client.js'
import { fetchSessionContexts, findSessionFile } from './lib/session-context.js'
import { scanSessionUsage } from './lib/usage-backfill.js'
import { needsBackfill } from './lib/usage-migration.js'
import { createUsageStore, toInputTokens } from './lib/usage-store.js'

export const name = 'context-meter'

const ROUTE_PATH = '/context-meter/stats'
/** 插件详情页「关于」用：版本号与发布档位（A/B/R）。 */
/** 全局 AGENTS 的真实路径，交给浏览器端拼交接引导词，避免在 client 里写死用户名。 */
const GLOBAL_AGENTS_FILE = join(homedir(), '.dsh', 'AGENTS.md')
const HANDOFF_PATH = '/context-meter/handoff'
/** 交接：计划档位 / 权限预设 / 交接文件解析，都是 /handoff 自动化流程的一部分。 */
const HANDOFF_PLAN_PATH = '/context-meter/handoff-plan'
const HANDOFF_PERMISSION_PATH = '/context-meter/handoff-permission'
const HANDOFF_DOC_PATH = '/context-meter/handoff-doc'
/** 交接：旧对话的工作模式（agentPreset）读 / 写，新对话要继承它。 */
const HANDOFF_AGENT_PRESET_PATH = '/context-meter/handoff-agent-preset'
/** 交接：确认后真正改计划/权限/停用标记；取消只清前端状态，不碰宿主机。 */
const HANDOFF_START_PATH = '/context-meter/handoff-start'
const HANDOFF_CANCEL_PATH = '/context-meter/handoff-cancel'
/** 交接失败卡片用：日志路径与「打开日志目录」。 */
const HANDOFF_LOG_PATH = '/context-meter/handoff-log'
const HANDOFF_OPEN_LOG_PATH = '/context-meter/handoff-open-log'

const HANDOFF_ROUTES = [
  HANDOFF_PLAN_PATH,
  HANDOFF_PERMISSION_PATH,
  HANDOFF_DOC_PATH,
  HANDOFF_AGENT_PRESET_PATH,
  HANDOFF_START_PATH,
  HANDOFF_CANCEL_PATH,
  HANDOFF_LOG_PATH,
  HANDOFF_OPEN_LOG_PATH,
]
/** 交接词里「权限」只认这几个预设名，避免把 Markdown 格式当值。 */
const PERMISSION_PRESETS = new Set(['read-only', 'workspace-write', 'danger-full-access', 'auto'])
/** 左侧栏着色用：批量返回多个会话的上下文占用率。 */
const CONTEXTS_PATH = '/context-meter/contexts'
/** 旧对话历史回填：POST 建任务，GET 查进度。 */
const BACKFILL_PATH = '/context-meter/backfill'
/** 浏览器端把 DOM 探测结果写到这里，方便在没有 devtools 时排查渲染问题。 */
const DEBUG_PATH = '/context-meter/debug'
const DEBUG_FILE = fileURLToPath(new URL('../debug.log', import.meta.url))
const require = createRequire(import.meta.url)
const PKG_NAME = 'dsh-usage-bar'
const PLUGIN_VERSION = (() => {
  try {
    return require('../package.json').version || ''
  } catch {
    return ''
  }
})()

/**
 * 每次插件被 DSH 加载时在 debug.log 里留一条 boot 记录。
 * 用来确认运行中的 host 到底是哪个版本——之前交接设置打 404 就是因为
 * host 还停在旧版，而磁盘上的模块和 client bundle 早已更新。
 */
export function bootLog(file = DEBUG_FILE) {
  try {
    const data = {
      kind: 'boot',
      version: PLUGIN_VERSION,
      routes: HANDOFF_ROUTES,
    }
    appendFileSync(file, '[' + new Date().toISOString() + '] boot ' + JSON.stringify(data) + '\n')
  } catch {
    // 写日志失败不影响启动
  }
}


/**
 * 顶栏进度条与左侧栏着色共用的配置。
 * 放在项目目录的 tint.json 里，改文件后 5 秒内浏览器端就会重新拉到，不需要重启 DSH。
 * warn / danger 是百分比阈值，window 是累计计费输入的上限（token）。
 * 默认值对应需求里的 60% / 80% 与 500M。
 */
const TINT_PATH = '/context-meter/tint'
const TINT_FILE = fileURLToPath(new URL('../tint.json', import.meta.url))
const PROFILE_DIR = join(homedir(), '.dsh', 'profiles', 'desktop')

/** 检测桌面 profile 是否装了两个数据源插件。 */
function detectSources() {
  const has = (pkg) => {
    try {
      return existsSync(join(PROFILE_DIR, 'node_modules', pkg, 'package.json'))
    } catch {
      return false
    }
  }
  return { context: has('dsh-context'), costMeter: has('dsh-cost-meter') }
}

/** 检测不到的来源强制关闭，避免配置卡显示可开启但实际无数据。 */
function applySourceAvailability(config) {
  const available = detectSources()
  return {
    ...config,
    sourceContext: available.context ? config.sourceContext : false,
    sourceCostMeter: available.costMeter ? config.sourceCostMeter : false,
  }
}


// 「标记停用」状态：只是给人看的标记，不碰会话内容。
// 存成项目目录下的 disabled.json，重启 DSH 也不丢；
// 放在 host 端是为了让 /handoff 命令也能顺手把原对话标记为停用。
const DISABLED_PATH = '/context-meter/disabled'
const UPDATE_PATH = '/context-meter/update'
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
    const parsed = JSON.parse(readFileSync(TINT_FILE, 'utf8'))
    return { ...normalizeTintConfig(parsed), source: 'tint.json' }
  } catch {
    return { ...normalizeTintConfig(TINT_DEFAULT), source: 'default' }
  }
}

/** 写回配置卡改动的字段；颜色沿用 tint.json 现有值，不由配置卡编辑。 */
function writeTintConfig(config) {
  const { source, ...fields } = config
  const tmp = TINT_FILE + '.tmp'
  writeFileSync(tmp, JSON.stringify(fields, null, 2) + '\n', 'utf8')
  renameSync(tmp, TINT_FILE)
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
 * 合并三个来源：累计值取较大者（三者都只是下界），
 * 实时信息优先用 billion-context；自采数据在两者都缺失时兜底。
 */
function mergeSession(ledger, bili, self, selfId) {
  const base = bili || ledger
  if (!base && !self) return null
  const sources = []
  if (self) sources.push('self')
  if (ledger) sources.push('cost-meter-ledger')
  if (bili) sources.push('billion-context')
  const selfInput = self ? toInputTokens(self) : 0
  const fallback = self
    ? {
        id: selfId || '',
        inputTokens: selfInput,
        cachedTokens: Number(self.cacheRead) || 0,
        outputTokens: Number(self.output) || 0,
        requests: Number(self.requests) || 0,
      }
    : null
  return {
    ...(base || fallback),
    title: (base && base.title) || '',
    requests: Math.max(
      Number(ledger && ledger.requests) || 0,
      Number(bili && bili.requests) || 0,
      Number(self && self.requests) || 0,
    ),
    inputTokens: Math.max(
      Number(ledger && ledger.inputTokens) || 0,
      Number(bili && bili.inputTokens) || 0,
      selfInput,
    ),
    cachedTokens: Math.max(
      Number(ledger && ledger.cachedTokens) || 0,
      Number(bili && bili.cachedTokens) || 0,
      Number(self && self.cacheRead) || 0,
    ),
    outputTokens: Math.max(
      Number(ledger && ledger.outputTokens) || 0,
      Number(bili && bili.outputTokens) || 0,
      Number(self && self.output) || 0,
    ),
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

/** 读 JSON 请求体，上限 16KB；只给回填路由用。 */
function readJsonBody(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('BODY_TOO_LARGE'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8')
        resolve(text ? JSON.parse(text) : {})
      } catch {
        reject(new Error('BAD_JSON'))
      }
    })
    req.on('error', reject)
  })
}

function readHandoffBody(req) {
  return readJsonBody(req).catch(() => ({}))
}

function backfillErrorText(code) {
  if (code === 'NO_SESSION_LOG') return '找不到该会话的日志文件'
  if (code === 'TOO_LARGE') return '会话日志超过 200MB，暂不支持回填'
  if (code === 'READ_FAILED') return '读取会话日志失败'
  return '回填失败：' + (code || '未知错误')
}

/** 按 id 取会话对象；服务缺失时返回 null。 */
function sessionById(ctx, sessionId) {
  try {
    const sessions = ctx.get('sessions')
    if (sessions && typeof sessions.get === 'function') return sessions.get(sessionId) || null
  } catch {
    // sessions 不可用时降级
  }
  return null
}

/** 读当前权限预设名；读不到返回空串，调用方自己降级。 */
function currentPermissionPreset(ctx, session) {
  if (!session) return ''
  try {
    return String(ctx.get('permissionPresets').current(session) || '')
  } catch {
    return ''
  }
}

/** 设置权限预设；失败返回原因，不抛错（交接不能被权限设置卡死）。 */
function applyPermissionPreset(ctx, sessionId, preset) {
  const session = sessionById(ctx, sessionId)
  if (!session) return { ok: false, reason: 'session 未就绪' }
  try {
    ctx.get('permissionPresets').set(session, preset)
    return { ok: true, preset }
  } catch (err) {
    return { ok: false, reason: String((err && err.message) || err) }
  }
}

/** 读会话的工作模式（agentPreset）；读不到返回空串。 */
function currentAgentPreset(ctx, session) {
  if (!session) return ''
  try {
    const presets = ctx.get('agentPresets')
    if (!presets || typeof presets.presetForSession !== 'function') return ''
    return String(presets.presetForSession(session) || '')
  } catch {
    return ''
  }
}

/**
 * 给会话设置工作模式。新会话刚建好时 agent 可能还没附着，
 * 所以轮询 agents.get(id) 最多 10 秒；失败只返回原因，不抛错。
 */
async function applyAgentPreset(ctx, sessionId, preset) {
  const agents = ctx.get('agents')
  const presets = ctx.get('agentPresets')
  if (!agents || !presets || typeof presets.select !== 'function') {
    return { ok: false, preset, reason: 'agentPresets 服务不可用' }
  }
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    const agent = agents.get(sessionId)
    if (agent) {
      try {
        const applied = await presets.select(agent, preset)
        return { ok: true, preset: String(applied || preset) }
      } catch (err) {
        return { ok: false, preset, reason: String((err && err.message) || err) }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return { ok: false, preset, reason: 'agent 未就绪' }
}

/** 清掉交接词里的 Markdown 格式与句读，只留值本身。 */
function cleanHandoffValue(raw) {
  return String(raw || '')
    .replace(/[`*_~]/g, '')
    .replace(/^[\s\-*>•]+/, '')
    .replace(/[。．.：:，,；;]+$/g, '')
    .trim()
}

/** 解析交接词里的权限与工作模式；权限不在白名单内时返回空串，让调用方回退。 */
export function parseHandoffDoc(text) {
  const source = String(text || '')
  const permissionMatch = source.match(/执行 handoff 时的权限[:：]\s*(.+)/)
  const presetMatch = source.match(/工作模式[:：]\s*(.+)/)
  const permission = cleanHandoffValue(permissionMatch ? permissionMatch[1] : '')
  return {
    permission: PERMISSION_PRESETS.has(permission) ? permission : '',
    agentPreset: cleanHandoffValue(presetMatch ? presetMatch[1] : ''),
  }
}

/** 把交接流程的每一步写进 debug.log，方便事后复盘。 */
function logHandoff(step, detail) {
  try {
    appendFileSync(
      DEBUG_FILE,
      '[' + new Date().toISOString() + '] handoff ' + step + ' ' + JSON.stringify(detail) + '\n',
    )
  } catch {
    // 写日志失败不影响主流程
  }
}

/**
 * 命令 handler：登记交接请求，并立刻把旧对话摆到「计划关闭 + 完全权限」。
 * 真正的写文件 / 新建对话 / 改名由浏览器端执行（只有客户端能调这些服务）。
 * commands 服务会 await handler 的返回值，所以计划档位能在这里先写盘再返回。
 */
async function enqueueHandoff(ctx, invocation, kind) {
  if (readTintConfig().handoffEnabled === false) {
    return { kind: 'error', text: '交接指令已在插件配置中关闭；开启「交接指令」后再试。' }
  }
  const sessionId = String(invocation?.agent?.id || '')
  if (!sessionId) {
    return { kind: 'error', text: '拿不到当前会话 id，无法登记交接请求。' }
  }
  // 1) 先读执行 handoff 时的权限与工作模式：交接词要写这两个值，新对话也要继承工作模式。
  const origSession = sessionById(ctx, sessionId)
  const origPreset = currentPermissionPreset(ctx, origSession)
  const agentPreset = currentAgentPreset(ctx, origSession)
  // 计划档位也要记下来：/handoff 命令提交会让这一回合的计划模式收尾，
  // 用户点「取消」时要把档位显式写回，否则界面看起来像「没恢复」。
  const planState = await readPlanState(ctx, sessionId)
  const origPlanTier = planState.ok && planState.body && planState.body.tier
    ? String(planState.body.tier)
    : 'light'
  // 2) 只登记请求：改计划/权限/停用标记都发生在浏览器端弹窗「确认」之后（start 路由），
  //    用户点「取消」时不会留下任何副作用。
  const queue = pendingHandoffs.get(sessionId) || []
  queue.push({
    kind,
    at: Date.now(),
    origPreset,
    agentPreset,
    origPlanTier,
  })
  pendingHandoffs.set(sessionId, queue)
  logHandoff('enqueue', { sessionId, kind, origPreset, agentPreset, origPlanTier })

  return {
    kind: 'success',
    text:
      kind === 'full'
        ? '已登记交接请求，请在弹窗中确认：确认后会生成交接文件、自动开新对话并读取交接文件。'
        : '已登记交接请求，请在弹窗中确认：确认后会生成本次对话的工作交接文件。',
  }
}

/**
 * 弹窗确认后调用：真正把旧对话摆到「计划关闭 + 完全权限」，并写入停用标记。
 * 返回交接词要用的 origPreset / agentPreset，供客户端继续编排。
 */
async function startHandoff(ctx, sessionId, kind) {
  const session = sessionById(ctx, sessionId)
  const origPreset = currentPermissionPreset(ctx, session)
  const agentPreset = currentAgentPreset(ctx, session)
  let plan = { ok: false, reason: 'skipped' }
  let permission = { ok: false, reason: 'skipped' }
  let oldAction = { ok: true, action: 'none' }
  if (kind === 'full') {
    plan = await setPlanTier(ctx, sessionId, 'off')
    permission = applyPermissionPreset(ctx, sessionId, 'danger-full-access')
    const tint = readTintConfig()
    const wanted = tint.showDisable === false ? 'none' : tint.handoffOldAction
    if (wanted === 'mark') {
      try {
        const ids = readDisabledIds()
        ids[normId(sessionId)] = { at: Date.now(), by: 'handoff' }
        writeDisabledIds(ids)
        oldAction = { ok: true, action: 'mark' }
      } catch {
        oldAction = { ok: false, action: 'mark', reason: '写入 disabled.json 失败' }
      }
    } else if (wanted === 'archive') {
      const sessions = ctx.get('sessions')
      try {
        if (sessions && typeof sessions.archive === 'function') {
          await sessions.archive(sessionId)
          oldAction = { ok: true, action: 'archive' }
        } else {
          oldAction = { ok: false, action: 'archive', reason: '当前 DSH 版本没有可用的会话归档接口' }
        }
      } catch (error) {
        oldAction = { ok: false, action: 'archive', reason: String((error && error.message) || error) }
      }
    }
  }
  logHandoff('start', { sessionId, kind, origPreset, agentPreset, plan, permission, oldAction })
  return { ok: true, kind, origPreset, agentPreset, plan, permission, oldAction }
}

export function apply(ctx) {
  // 自采用量：DSH 的 assistant/message 事件自带 usage，和 cost-meter 记账同源。
  // 先 load 历史，再监听新事件；插件卸载时 flush 一次。
  const usageStore = createUsageStore()
  usageStore.load()
  // 旧会话的 createdAt 用它判断；sessions 是可选的，拿不到就不提示回填。
  const sessions = ctx.get('sessions')
  const backfillJobs = new Map()
  const BACKFILL_MAX_AGE_MS = 10 * 60 * 1000

  function pruneBackfillJobs() {
    const now = Date.now()
    for (const [id, job] of backfillJobs) {
      if (now - job.createdAt > BACKFILL_MAX_AGE_MS) backfillJobs.delete(id)
    }
  }

  function publicJob(job) {
    return {
      jobId: job.id,
      sessionId: job.sessionId,
      status: job.status,
      progress: job.progress,
      result: job.result,
      error: job.error,
    }
  }

  async function runBackfill(job) {
    try {
      const file = findSessionFile(job.sessionId)
      if (!file) {
        const error = new Error('NO_SESSION_LOG')
        error.code = 'NO_SESSION_LOG'
        throw error
      }
      const totals = await scanSessionUsage(file, {
        onProgress: (ratio) => {
          job.progress = Math.max(0, Math.min(1, ratio))
        },
      })
      usageStore.setBaseline(job.sessionId, totals)
      usageStore.flush()
      job.status = 'done'
      job.progress = 1
      job.result = {
        inputTokens: toInputTokens(totals),
        totalTokens: totals.input + totals.cacheRead + totals.cacheWrite + totals.output,
        requests: totals.requests,
      }
    } catch (error) {
      job.status = 'error'
      job.error = backfillErrorText(error && error.code)
    }
  }

  ctx.effect(() => () => usageStore.dispose(), 'context-meter: usage store')
  ctx.on('session/event', (session, event) => {
    if (!event || event.type !== 'assistant/message') return
    const usage = event.data && event.data.usage
    if (!usage) return
    usageStore.fold(session && session.id, usage)
  })

  ctx.inject(['commands'], (cmdCtx) => {
    cmdCtx.effect(
      () =>
        cmdCtx.commands.register({
          name: 'handoff',
          description: '交接并新开对话：生成交接文件，新建「原名 #N」对话并在其中读取交接文件',
          handler: (invocation) => enqueueHandoff(cmdCtx, invocation, 'full'),
        }),
      'context-meter: handoff command',
    )
    cmdCtx.effect(
      () =>
        cmdCtx.commands.register({
          name: 'handoff-file',
          description: '只生成交接文件（不改动对话）',
          handler: (invocation) => enqueueHandoff(cmdCtx, invocation, 'file'),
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

            const tint = readTintConfig()
            const [ledger, stats] = await Promise.all([
              tint.sourceCostMeter && wantId
                ? fetchLedgerSession(wantId).catch(() => null)
                : Promise.resolve(null),
              tint.sourceContext ? fetchBiliStats().catch(() => null) : Promise.resolve(null),
            ])

            const all =
              stats && Array.isArray(stats.sessions) ? stats.sessions.map(pickSession) : []
            // billion-context 的会话 id 形如 session-<uuid>，两端都接受
            const biliMatch = wantId
              ? all.find((s) => s.id === wantId || s.id === 'session-' + wantId) || null
              : null
            const self = wantId
              ? usageStore.getByAny([wantId, ledger && ledger.id, biliMatch && biliMatch.id])
              : null

            // 不带 sessionId（左侧栏要全量）时，把账本与自采里所有会话也并进来，
            // 否则老对话/新对话在 billion-context 里查不到，侧栏永远是 0%。
            let visible = all
            if (!wantId) {
              const ledgerAll = tint.sourceCostMeter
                ? await fetchAllLedgerSessions().catch(() => new Map())
                : new Map()
              const merged = new Map()
              for (const item of all) merged.set(normId(item.id), item)
              for (const [id, entry] of ledgerAll) {
                merged.set(id, mergeSession(entry, merged.get(id) || null, usageStore.getByAny([id])))
              }
              // 只在自采里出现、billion-context 与账本都没有的会话（例如没装 cost-meter）
              for (const [id, entry] of Object.entries(usageStore.snapshot().sessions)) {
                const key = normId(id)
                if (merged.has(key)) continue
                merged.set(key, mergeSession(null, null, entry, id))
              }
              visible = [...merged.values()]
            }

            const session = mergeSession(ledger, biliMatch, self, wantId)
            const bareId = String(wantId).replace(/^session-/, '')
            const live =
              sessions && typeof sessions.get === 'function'
                ? sessions.get(wantId) || sessions.get(bareId) || sessions.get('session-' + bareId)
                : null
            const sessionCreatedAt =
              live && live.header ? Number(live.header.createdAt) || 0 : 0
            const migration = wantId
              ? needsBackfill({
                  self,
                  ledger,
                  bili: biliMatch,
                  sessionCreatedAt,
                  startedAt: usageStore.startedAt(),
                })
              : { needed: false }
            const biliUp = Boolean(stats && Array.isArray(stats.sessions))
            const ledgerReadable = !ledgerLastError()
            const selfReadable = usageStore.size() > 0
            const available = biliUp || ledgerReadable || selfReadable

            if (!session) {
              json(res, 200, {
                ok: available,
                error: available ? null : '统计来源不可用（billion-context 未运行，cost-meter 账本不可读，自采无数据）',
                sessions: visible,
                session: null,
                migration,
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
              migration,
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
          path: BACKFILL_PATH,
          handler: async (req, res) => {
            pruneBackfillJobs()
            if (req.method === 'POST') {
              let body
              try {
                body = await readJsonBody(req)
              } catch (error) {
                json(res, 400, { ok: false, error: error.message })
                return
              }
              const sessionId = String((body && body.sessionId) || '').trim()
              if (!sessionId) {
                json(res, 400, { ok: false, error: '缺少 sessionId' })
                return
              }
              for (const job of backfillJobs.values()) {
                if (job.sessionId === sessionId && job.status === 'running') {
                  json(res, 200, { ok: true, ...publicJob(job) })
                  return
                }
              }
              const job = {
                id: 'bf_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
                sessionId,
                status: 'running',
                progress: 0,
                createdAt: Date.now(),
                result: null,
                error: null,
              }
              backfillJobs.set(job.id, job)
              runBackfill(job)
              json(res, 200, { ok: true, ...publicJob(job) })
              return
            }
            if (req.method !== 'GET') {
              res.writeHead(405, { allow: 'GET, POST' })
              res.end()
              return
            }
            const url = new URL(req.url || BACKFILL_PATH, 'http://localhost')
            const jobId = url.searchParams.get('jobId') || ''
            const job = backfillJobs.get(jobId)
            if (!job) {
              json(res, 404, { ok: false, error: 'job 不存在或已过期' })
              return
            }
            json(res, 200, { ok: true, ...publicJob(job) })
          },
        }),
      'context-meter: backfill route',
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
          path: HANDOFF_PLAN_PATH,
          handler: async (req, res) => {
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'POST' })
              res.end()
              return
            }
            const body = await readHandoffBody(req)
            const sessionId = String(body.sessionId || '')
            const tier = String(body.tier || '')
            if (!sessionId || (tier !== 'off' && tier !== 'light' && tier !== 'full')) {
              json(res, 400, { ok: false, error: 'sessionId 与 tier（off / light / full）必填' })
              return
            }
            const result = await setPlanTier(ctx, sessionId, tier)
            logHandoff('plan', { sessionId, tier, result })
            json(res, 200, { ...result, sessionId, tier })
          },
        }),
      'context-meter: handoff plan route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_PERMISSION_PATH,
          handler: async (req, res) => {
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'POST' })
              res.end()
              return
            }
            const body = await readHandoffBody(req)
            const sessionId = String(body.sessionId || '')
            const preset = String(body.preset || '')
            if (!sessionId || !preset) {
              json(res, 400, { ok: false, error: 'sessionId 与 preset 必填' })
              return
            }
            const result = applyPermissionPreset(ctx, sessionId, preset)
            logHandoff('permission', { sessionId, preset, result })
            json(res, result.ok ? 200 : 409, { ...result, sessionId, preset })
          },
        }),
      'context-meter: handoff permission route',
    )

    // 确认后启动：改计划/权限/停用标记都放在这里，保证「取消」无副作用。
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_START_PATH,
          handler: async (req, res) => {
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'POST' })
              res.end()
              return
            }
            const body = await readHandoffBody(req)
            const sessionId = String(body.sessionId || '')
            const kind = body.kind === 'file' ? 'file' : 'full'
            if (!sessionId) {
              json(res, 400, { ok: false, error: 'sessionId 必填' })
              return
            }
            const result = await startHandoff(ctx, sessionId, kind)
            json(res, 200, { ...result, sessionId })
          },
        }),
      'context-meter: handoff start route',
    )

    // 取消：把计划档位写回交接前的值（start 从未执行，权限与停用标记都没动），再让前端收起弹窗。
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_CANCEL_PATH,
          handler: async (req, res) => {
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'POST' })
              res.end()
              return
            }
            const body = await readHandoffBody(req)
            const sessionId = String(body.sessionId || '')
            const origPreset = String(body.origPreset || '')
            // 取消时把权限与计划档位都写回交接前的值：确认后 host 可能已经改过两者，
            // 只关弹窗不重写的话，界面会停在「完全权限 / 计划关闭」。
            let permission = { ok: false, reason: 'skipped' }
            if (sessionId && origPreset) {
              permission = applyPermissionPreset(ctx, sessionId, origPreset)
            }
            const planTier = String(body.planTier || '')
            let plan = { ok: false, reason: 'skipped' }
            if (sessionId && (planTier === 'off' || planTier === 'light' || planTier === 'full')) {
              plan = await setPlanTier(ctx, sessionId, planTier)
            }
            if (sessionId) logHandoff('cancel-restore', { sessionId, origPreset, planTier, permission, plan })
            json(res, 200, { ok: true, sessionId, cancelled: true, permission, plan })
          },
        }),
      'context-meter: handoff cancel route',
    )

    // 失败卡片显示日志绝对路径。
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_LOG_PATH,
          handler: (req, res) => {
            if (req.method !== 'GET') {
              res.writeHead(405, { allow: 'GET' })
              res.end()
              return
            }
            json(res, 200, { ok: true, path: DEBUG_FILE })
          },
        }),
      'context-meter: handoff log route',
    )

    // 用资源管理器打开 debug.log 所在目录并选中该文件。
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_OPEN_LOG_PATH,
          handler: (req, res) => {
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'POST' })
              res.end()
              return
            }
            try {
              const child = spawn('explorer.exe', ['/select,' + DEBUG_FILE], {
                detached: true,
                stdio: 'ignore',
                windowsHide: true,
              })
              child.unref()
              json(res, 200, { ok: true, path: DEBUG_FILE })
            } catch (error) {
              json(res, 409, { ok: false, error: String((error && error.message) || error) })
            }
          },
        }),
      'context-meter: handoff open log route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_AGENT_PRESET_PATH,
          handler: async (req, res) => {
            if (req.method === 'GET') {
              let sessionId = ''
              try {
                const url = new URL(req.url || HANDOFF_AGENT_PRESET_PATH, 'http://localhost')
                sessionId = url.searchParams.get('sessionId') || ''
              } catch {
                // 查询串异常时按空会话处理
              }
              if (!sessionId) {
                json(res, 400, { ok: false, error: 'sessionId 必填' })
                return
              }
              const preset = currentAgentPreset(ctx, sessionById(ctx, sessionId))
              if (preset) json(res, 200, { ok: true, preset })
              else json(res, 200, { ok: false, reason: '未记录工作模式' })
              return
            }
            if (req.method !== 'POST') {
              res.writeHead(405, { allow: 'GET, POST' })
              res.end()
              return
            }
            const body = await readHandoffBody(req)
            const sessionId = String(body.sessionId || '')
            const preset = String(body.preset || '')
            if (!sessionId || !preset) {
              json(res, 400, { ok: false, error: 'sessionId 与 preset 必填' })
              return
            }
            const result = await applyAgentPreset(ctx, sessionId, preset)
            logHandoff('agent-preset', { sessionId, preset, result })
            json(res, result.ok ? 200 : 409, { ...result, sessionId })
          },
        }),
      'context-meter: handoff agent preset route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: HANDOFF_DOC_PATH,
          handler: (req, res) => {
            if (req.method !== 'GET') {
              res.writeHead(405, { allow: 'GET' })
              res.end()
              return
            }
            let file = ''
            try {
              const url = new URL(req.url || HANDOFF_DOC_PATH, 'http://localhost')
              file = url.searchParams.get('path') || ''
            } catch {
              file = ''
            }
            if (!file) {
              json(res, 400, { ok: false, error: 'path 必填' })
              return
            }
            let text = ''
            try {
              text = readFileSync(file, 'utf8')
            } catch (err) {
              json(res, 404, { ok: false, error: String((err && err.message) || err) })
              return
            }
            const doc = parseHandoffDoc(text)
            json(res, 200, { ok: true, permission: doc.permission, agentPreset: doc.agentPreset })
          },
        }),
      'context-meter: handoff doc route',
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
          handler: async (req, res) => {
            if (req.method === 'GET') {
              json(res, 200, { ok: true, ...applySourceAvailability(readTintConfig()), available: detectSources() })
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
            if (!body) {
              json(res, 400, { ok: false, error: '请求体必须是 JSON 对象' })
              return
            }

            const result = validatePatch(body, readTintConfig())
            if (!result.ok) {
              json(res, 400, { ok: false, error: result.error })
              return
            }
            const config = applySourceAvailability(result.config)
            try {
              writeTintConfig(config)
            } catch (error) {
              json(res, 500, { ok: false, error: '写入 tint.json 失败：' + error.message })
              return
            }
            json(res, 200, { ok: true, ...config, source: 'tint.json', available: detectSources() })
          },
        }),
      'context-meter: tint route',
    )

    // 详情页「有可用更新」：本地版本与 npm 最新版对比；点击后调用 plugin-manager 更新。
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: UPDATE_PATH,
          handler: async (req, res) => {
            let pm = null
            try {
              pm = ctx.get('pluginManager')
            } catch {
              pm = null
            }
            if (!pm || typeof pm.listVersions !== 'function') {
              json(res, 503, { ok: false, error: 'plugin-manager 服务不可用' })
              return
            }
            if (req.method === 'GET') {
              try {
                const versions = await pm.listVersions(PKG_NAME)
                const latest = Array.isArray(versions) && versions.length ? String(versions[0].version || '') : ''
                json(res, 200, { ok: true, current: PLUGIN_VERSION, latest, available: Boolean(latest && latest !== PLUGIN_VERSION) })
              } catch (error) {
                json(res, 502, { ok: false, error: '检查更新失败：' + (error && error.message ? error.message : String(error)) })
              }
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
                if (size > 4 * 1024) break
                chunks.push(chunk)
              }
              body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            } catch {
              body = null
            }
            try {
              const versions = await pm.listVersions(PKG_NAME)
              const version = body && body.version ? String(body.version) : Array.isArray(versions) && versions.length ? String(versions[0].version || '') : ''
              if (!version) {
                json(res, 409, { ok: false, error: '没有可安装的新版本' })
                return
              }
              const result = await pm.updateBundle(PKG_NAME, version)
              json(res, 200, { ok: true, version, result })
            } catch (error) {
              json(res, 500, { ok: false, error: '更新失败：' + (error && error.message ? error.message : String(error)) })
            }
          },
        }),
      'context-meter: update route',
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

    bootLog()
  })
}
