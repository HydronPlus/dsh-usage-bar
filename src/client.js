/**
 * ContextMeter — 浏览器半边。
 *
 * 注册到会话头部标题行（conversation.session.header.actions），
 * 排在「费用明细」之后、「x 个子智能体」之前，显示：
 *
 *   累计计费输入 Tokens  [▓▓▓▓░░░░░░]  250M / 500M  ·  50.0%
 *
 * 数据来自 host 的同源路由 /context-meter/stats
 * （host 合并 cost-meter 账本与 billion-context 的统计）。
 *
 * 上限与分档来自 tint.json（host 每 5 秒转发一次）：
 *   window  计费上限，默认 500M；顶栏百分比、空态上限、预警点都用它
 *   warn    黄色起点，默认 60%
 *   danger  红色起点，默认 80%
 *   0–40% 绿、40%–warn 白；warn–danger 用 warnColor、danger 以上用 dangerColor
 * 轨道上的黄、红斜纹警示区跟随 warn / danger 阈值移动。
 */
window.__ModuleLoader__.load({
  id: 'dsh-usage-bar',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    /** 配置拉不到时的兜底上限：500M（十进制，token 计数口径）。 */
    const DEFAULT_WINDOW = 500 * 1000 * 1000
    const POLL_MS = 4000
    const ROUTE = '/context-meter/stats'
    const HANDOFF_ROUTE = '/context-meter/handoff'
    const BACKFILL_ROUTE = '/context-meter/backfill'
    /** 交接请求轮询间隔。 */
    const HANDOFF_POLL_MS = 1500

    const CSS = `
.__cm-host{display:inline-flex;align-items:center;min-width:0}
.__cm-pill{display:inline-flex;align-items:center;gap:8px;max-width:100%;min-width:0;
  padding:3px 10px;border-radius:999px;background:rgba(128,128,128,.08);
  font-size:12px;line-height:16px;white-space:nowrap;cursor:default;
  transition:background .15s ease}
.__cm-pill:hover{background:rgba(128,128,128,.16)}
.__cm-label{color:inherit;opacity:.72;flex:none}
.__cm-track{position:relative;flex:none;width:clamp(96px,16vw,180px);height:10px;border-radius:5px;
  background:rgba(128,128,128,.30);overflow:hidden;
  box-shadow:inset 0 0 0 1px rgba(128,128,128,.18)}
.__cm-zone{position:absolute;top:0;bottom:0;pointer-events:none}
.__cm-fill{position:absolute;top:0;bottom:0;left:0;border-radius:5px 0 0 5px;
  transition:width .35s ease,background-color .35s ease}
.__cm-num{font-variant-numeric:tabular-nums;flex:none}
.__cm-sep{opacity:.55;flex:none}
.__cm-idle{opacity:.55}
.__cm-warn{display:inline-flex;align-items:center;gap:6px;margin-left:6px;padding:2px 8px;
  border-radius:999px;background:rgba(230,167,0,.12);color:#e6a700;
  font-size:12px;line-height:16px;white-space:nowrap;flex:none}
.__cm-warn-icon{display:block;flex:none}
.__cm-warn-text{flex:none}
.__cm-warn-btn{padding:0 6px;border:1px solid rgba(230,167,0,.45);border-radius:4px;
  background:transparent;color:inherit;font:inherit;font-size:11px;line-height:16px;cursor:pointer}
.__cm-warn-btn:hover{background:rgba(230,167,0,.18)}
.__cm-progress{display:inline-flex;align-items:center;gap:4px}
.__cm-progress-track{width:56px;height:4px;border-radius:2px;background:rgba(230,167,0,.25);overflow:hidden}
.__cm-progress-fill{display:block;height:100%;background:#e6a700;transition:width .2s linear}
.__cm-progress-pct{font-variant-numeric:tabular-nums}
.__cm-banner .__cm-progress-track{width:180px}
.__cm-banner{position:fixed;left:50%;transform:translateX(-50%);z-index:900;
  display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;
  max-width:calc(100vw - 32px);padding:7px 14px;border-radius:8px;
  background:rgba(43,36,24,.96);border:1px solid rgba(230,167,0,.55);
  color:#e6a700;font-size:13px;line-height:20px;white-space:nowrap;
  box-shadow:0 6px 24px rgba(0,0,0,.35);pointer-events:auto}
.__cm-banner-text{opacity:.92;white-space:normal}
.__cm-banner-btn{padding:0 8px;border:1px solid rgba(230,167,0,.45);border-radius:4px;
  background:transparent;color:inherit;font:inherit;font-size:11px;line-height:16px;cursor:pointer}
.__cm-banner-btn:hover{background:rgba(230,167,0,.18)}
.__cm-banner-busy{opacity:.7;cursor:default}
.__cm-off{display:inline-flex;align-items:center;justify-content:center;
  width:20px;height:20px;padding:0;margin:0 2px 0 0;border:0;border-radius:4px;
  background:transparent;color:inherit;opacity:.55;cursor:pointer;
  line-height:0;font-family:inherit;
  order:-1;flex:none}
.__cm-off svg{display:block;width:15px;height:15px}
.__cm-off:hover{opacity:1;background:rgba(128,128,128,.2)}
.__cm-off-on{opacity:.95;color:#c9a227}
.__cm-off-on:hover{opacity:1;color:#e0b62e}
@media (max-width:1100px){.__cm-label{display:none}.__cm-warn-text{display:none}.__cm-banner-text{display:none}}
`


    /** apply 时的 ctx，供组件里的交接动作使用。 */
    let runtimeCtx = null
    // host 通过 /context-meter/stats 带回来的真实路径（避免在这里写死用户名）
    const globalPaths = { globalAgents: '' }

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

    /** 20261128-001234 */
    function formatStamp(d) {
      const pad = (n) => String(n).padStart(2, '0')
      return (
        String(d.getFullYear()) +
        pad(d.getMonth() + 1) +
        pad(d.getDate()) +
        '-' +
        pad(d.getHours()) +
        pad(d.getMinutes()) +
        pad(d.getSeconds())
      )
    }

    /**
     * 下一个标题：Create -> Create #2；Create #1 -> Create #2；Create #2 -> Create #3。
     */
    function nextTitle(title) {
      const base = String(title || '').trim()
      const m = /^(.*?)\s*#(\d+)$/.exec(base)
      if (m) return m[1].trim() + ' #' + (Number(m[2]) + 1)
      return (base || '对话') + ' #2'
    }

    /** 读会话标题：projection 优先，其次 summary 上的兼容字段。 */
    function readTitle(ctx, sessionId) {
      try {
        const sessions = ctx.get('sessions')
        const snap = sessions.list.getSnapshot()
        const proj = snap.projectionsBySession && snap.projectionsBySession[sessionId]
        if (proj) {
          if (typeof proj.title === 'string') return proj.title
          if (proj.title && typeof proj.title === 'object' && typeof proj.title.value === 'string') {
            return proj.title.value
          }
        }
        const row = snap.byId && snap.byId[sessionId]
        if (row) {
          if (typeof row.title === 'string') return row.title
          if (typeof row.displayTitle === 'string') return row.displayTitle
        }
      } catch {
        // 拿不到标题时退回空串
      }
      return ''
    }

    /** 借一个已 retain 的 binding；没有就临时 retain，用完 release。 */
    async function withBinding(ctx, sessionId, fn) {
      const sessions = ctx.get('sessions')
      const direct = sessions.binding(sessionId)
      if (direct && direct.session) return fn(direct)
      let ref = null
      try {
        ref = sessions.retain(sessionId, { source: 'controllerOperation' })
        const binding = ref && ref.ready ? await ref.ready : ref
        return await fn(binding)
      } finally {
        if (ref && typeof ref.release === 'function') ref.release()
      }
    }

    /** 等会话不再 running（最多 timeoutMs），用于等模型把交接文件写完。 */
    async function waitIdle(ctx, sessionId, timeoutMs) {
      const deadline = Date.now() + timeoutMs
      await sleep(400)
      while (Date.now() < deadline) {
        try {
          const binding = ctx.get('sessions').binding(sessionId)
          if (binding && !binding.session.getSnapshot().running) return true
        } catch {
          return false
        }
        await sleep(600)
      }
      return false
    }

    /** 调 startSession 之后等列表里冒出新的会话 id。 */
    async function waitNewSession(ctx, before, timeoutMs) {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        await sleep(150)
        try {
          const ids = ctx.get('sessions').list.getSnapshot().ids || []
          for (const id of ids) if (!before.has(id)) return id
        } catch {
          return ''
        }
      }
      return ''
    }

    function buildWritePrompt(filePath) {
      return [
        '请把本次对话的工作交接内容写成一份 Markdown 文档，保存到这个绝对路径：',
        filePath,
        '',
        '要求：',
        '1. 正文用中文，Markdown 格式；第一行写成「# 工作交接：<本次对话的标题>」。',
        '2. 至少包含：当前任务与目标、已完成的工作、修改过的文件（写完整绝对路径）、关键决策与原因、未完成事项与下一步、需要注意的约定或风险。',
        '3. 只写确实发生在本次对话里的内容；不确定的标成「未确认」，不要编造。',
        '4. 如果目标目录还不存在，请先创建。',
        '5. 文件写完后，在你的回复最后单独一行输出：交接文件已生成：<完整路径>',
      ].join('\n')
    }

    function buildBootstrapPrompt(filePath, cwd, globalAgents) {
      const lines = [
        '这是一个从上一个对话接续的新对话。请先读取下面这些文件，了解当前状态，再开始工作：',
        '1. ' + (globalAgents || '~/.dsh/AGENTS.md'),
      ]
      if (cwd) {
        lines.push('2. ' + cwd.replace(/[\\/]+$/, '') + '/AGENTS.md（若存在）')
        lines.push('3. ' + cwd.replace(/[\\/]+$/, '') + '/README.md（若存在）')
        lines.push('4. ' + cwd.replace(/[\\/]+$/, '') + '/MEMORY/MEMORY.md（若存在）')
      }
      lines.push('')
      lines.push('交接文件（上一个对话的工作总结）：')
      lines.push(filePath)
      lines.push('')
      lines.push('读完后用两三句话概括你理解的当前状态和下一步，然后等我的指令。')
      return lines.join('\n')
    }

    /**
     * 执行一次交接请求。
     *   kind === 'file'  只让模型写交接文件；
     *   kind === 'full'  写完之后新建「原名 #N」对话，并在新对话草稿里预填读取清单。
     */
    async function runHandoff(ctx, sessionId, kind) {
      const sessions = ctx.get('sessions')
      const ui = ctx.get('uiWorkspace')
      const title = readTitle(ctx, sessionId)
      let cwd = ''
      try {
        const row = sessions.list.getSnapshot().byId[sessionId]
        cwd = (row && row.cwd) || ''
      } catch {
        cwd = ''
      }

      const dir = (cwd ? cwd.replace(/[\\/]+$/, '') + '/' : '') + 'Handoff'
      const filePath = dir + '/handoff-' + formatStamp(new Date()) + '.md'

      await withBinding(ctx, sessionId, async (binding) => {
        await binding.session.prompt([{ type: 'text', text: buildWritePrompt(filePath) }], 'queue')
      })

      if (kind !== 'full') return

      await waitIdle(ctx, sessionId, 300000)

      const before = new Set(sessions.list.getSnapshot().ids || [])
      ui.startSession(undefined, {
        prompt: buildBootstrapPrompt(filePath, cwd, globalPaths.globalAgents),
        whenDraftExists: 'replace',
      })

      const newId = await waitNewSession(ctx, before, 10000)
      if (!newId) return

      const wanted = nextTitle(title)
      try {
        await withBinding(ctx, newId, async (binding) => {
          await binding.session.rename(wanted)
        })
      } catch {
        // 改名失败不影响交接本身
      }
    }

    function format(n) {
      if (!Number.isFinite(n) || n < 0) return '--'
      const m = n / 1e6
      if (m >= 100) return String(Math.round(m)) + 'M'
      if (m >= 10) return (Math.round(m * 10) / 10).toFixed(1).replace(/\.0$/, '') + 'M'
      if (m >= 1) return m.toFixed(1) + 'M'
      if (n >= 1e3) return Math.round(n / 1e3) + 'K'
      return String(Math.round(n))
    }

    /** 进度条本体与数字共用的颜色：阈值与颜色都来自 tint.json。 */
    function bodyColor(pct) {
      const warn = Number(tintConfig.warn)
      const danger = Number(tintConfig.danger)
      const d = Number.isFinite(danger) ? danger : 80
      const w = Number.isFinite(warn) ? warn : 60
      if (pct >= d) return tintConfig.dangerColor
      if (pct >= w) return tintConfig.warnColor
      if (pct >= 40) return '#ffffff'
      return '#3fb950'
    }

    /** 把 #rrggbb 转成带透明度的 rgba，给轨道上的斜纹警示区用。 */
    function isHexColor(value) {
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    }

    function hexToRgba(hex, alpha) {
      const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''))
      if (!m) return 'rgba(128,128,128,' + alpha + ')'
      const n = parseInt(m[1], 16)
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')'
    }

    function clampPct(value, fallback) {
      const n = Number(value)
      if (!Number.isFinite(n)) return fallback
      return Math.max(0, Math.min(100, n))
    }

    /** 轨道上的一段斜纹警示区：left/right 是百分比位置。 */
    function zoneStyle(left, right, color) {
      return {
        left: left + '%',
        width: Math.max(0, right - left) + '%',
        backgroundImage:
          'repeating-linear-gradient(45deg,' + hexToRgba(color, 0.55) + ' 0 3px,transparent 3px 7px)',
      }
    }

    // 绿色档（0–GREEN_ZONE_END）的未覆盖段显示绿色斜纹，和黄色/红色警示区一致。
    // 颜色与 bodyColor 的 <40% 绿保持一致，不单独进 tint.json。
    const GREEN_ZONE_END = 40
    const GREEN_COLOR = '#3fb950'

    const SOURCE_LABEL = {
      'cost-meter-ledger': 'cost-meter 账本',
      'billion-context': 'billion-context 实时统计',
    }

    const WARN_TEXT = 'dsh-usage-bar'
    const BACKFILL_LABEL = '统计历史Tokens'

    // 调试开关：在 DevTools 执行 localStorage.setItem('cm-warn', 'always') 后刷新，
    // 即使有外部数据也常驻显示警告，方便观察样式；removeItem 后恢复条件显示。
    function warnAlways() {
      try {
        if (window.__CM_WARN_ALWAYS__) return true
        return Boolean(window.localStorage) && window.localStorage.getItem('cm-warn') === 'always'
      } catch {
        return false
      }
    }

    function progressText(ratio) {
      const pct = Math.max(0, Math.min(100, Math.round((Number(ratio) || 0) * 100)))
      return pct + '%'
    }

    /**
     * 回填进度的展示值：真实进度优先；没有真实进度时缓慢爬向 90%，
     * 避免后端扫描太快导致进度条一闪而过。
     */
    function advanceShownProgress(current, realPercent) {
      const shown = Math.max(0, Math.min(100, Number(current) || 0))
      const real = Math.max(0, Math.min(100, Number(realPercent) || 0))
      return Math.min(100, Math.max(shown, real, Math.min(90, shown + 2)))
    }

    /**
     * 完成动画：从当前展示值按固定速度（25%/秒）走到 100%，
     * 与前面本地慢爬的速度接近，避免后段突然加速。
     */
    function finishProgressAt(from, elapsedMs) {
      const start = Math.max(0, Math.min(100, Number(from) || 0))
      const elapsed = Math.max(0, Number(elapsedMs) || 0)
      return Math.round(Math.min(100, start + (elapsed / 1000) * 25))
    }

    /**
     * 对话区上方悬浮警告条的 top：以 View tab 行底部为基准再加 10px。
     * 量不到 tab 行（新会话页等）时回退 48px，避免掉到屏幕外。
     */
    function bannerTop(tablistBottom) {
      const bottom = Number(tablistBottom)
      return Math.max(48, Math.round((Number.isFinite(bottom) ? bottom : 0) + 10))
    }

    function errorText(err) {
      if (err && err.message) return String(err.message)
      return String(err || '回填失败')
    }

    /** 黄色三角感叹号，不依赖图标库。 */
    function WarnIcon() {
      return h(
        'svg',
        {
          className: '__cm-warn-icon',
          viewBox: '0 0 16 16',
          width: 14,
          height: 14,
          'aria-hidden': 'true',
        },
        h('path', { d: 'M8 1.6 15 14H1L8 1.6Z', fill: '#e6a700' }),
        h('path', { d: 'M8 5.6v3.8', stroke: '#1f1f1f', strokeWidth: 1.6, strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 11.7, r: 0.9, fill: '#1f1f1f' }),
      )
    }

    function Meter(props) {
      const sessionId = props.sessionId
      const [state, setState] = React.useState({ status: 'loading', data: null, meta: null })
      const [refresh, setRefresh] = React.useState(0)
      const [backfill, setBackfill] = React.useState(null)
      const backfillTimer = React.useRef(0)
      const [shownProgress, setShownProgress] = React.useState(0)
      const [finishing, setFinishing] = React.useState(false)
      const shownRef = React.useRef(0)
      const progressTimer = React.useRef(0)
      const hideTimer = React.useRef(0)
      const [bannerTopPx, setBannerTopPx] = React.useState(48)

      // setShownProgress 的同步版：完成动画和轮询都要读到最新展示值，state 是异步的。
      function updateShown(value) {
        const next = Math.max(0, Math.min(100, Number(value) || 0))
        shownRef.current = next
        setShownProgress(next)
      }

      // 警告条挂在对话区上方：测量 View tab 行底部，窗口变化或布局重建时重算。
      React.useEffect(() => {
        const measure = () => {
          const tabs = document.querySelector('[role="tablist"]')
          const rect = tabs ? tabs.getBoundingClientRect() : null
          setBannerTopPx(rect && rect.bottom > 0 ? bannerTop(rect.bottom) : 48)
        }
        measure()
        const timer = window.setInterval(measure, 1000)
        window.addEventListener('resize', measure)
        return () => {
          window.clearInterval(timer)
          window.removeEventListener('resize', measure)
        }
      }, [])

      React.useEffect(() => {
        setBackfill(null)
        setFinishing(false)
        updateShown(0)
        if (backfillTimer.current) {
          window.clearInterval(backfillTimer.current)
          backfillTimer.current = 0
        }
        if (progressTimer.current) {
          window.clearInterval(progressTimer.current)
          progressTimer.current = 0
        }
        if (hideTimer.current) {
          window.clearTimeout(hideTimer.current)
          hideTimer.current = 0
        }
        return () => {
          if (backfillTimer.current) {
            window.clearInterval(backfillTimer.current)
            backfillTimer.current = 0
          }
          if (progressTimer.current) {
            window.clearInterval(progressTimer.current)
            progressTimer.current = 0
          }
          if (hideTimer.current) {
            window.clearTimeout(hideTimer.current)
            hideTimer.current = 0
          }
        }
      }, [sessionId])

      React.useEffect(() => {
        let alive = true
        let timer = 0

        async function load() {
          if (!sessionId) {
            if (alive) setState({ status: 'nodata', data: null, meta: { reason: 'no-session-id' } })
            return
          }
          try {
            const url = ROUTE + '?sessionId=' + encodeURIComponent(sessionId)
            const res = await fetch(url, { cache: 'no-store', headers: { accept: 'application/json' } })
            const body = await res.json()
            if (!alive) return
            if (body && body.ok && body.session) {
              setState({ status: 'ok', data: body.session, meta: body })
            } else if (body && body.ok === false) {
              setState({ status: 'unavailable', data: null, meta: body })
            } else {
              setState({ status: 'nodata', data: null, meta: body })
            }
          } catch {
            if (alive) setState({ status: 'unavailable', data: null, meta: { error: '网络请求失败' } })
          }
        }

        load()
        timer = window.setInterval(load, POLL_MS)
        return () => {
          alive = false
          window.clearInterval(timer)
        }
      }, [sessionId, refresh])

      // 交接请求轮询：/handoff 或 /handoff-file 在 host 端登记后由这里执行。
      React.useEffect(() => {
        if (!sessionId || !runtimeCtx) return undefined
        let alive = true
        let busy = false

        async function tick() {
          if (!alive || busy) return
          try {
            const res = await fetch(
              HANDOFF_ROUTE + '?sessionId=' + encodeURIComponent(sessionId),
              { cache: 'no-store', headers: { accept: 'application/json' } },
            )
            const body = await res.json()
            if (!alive || !body || !body.ok) return
            const list = Array.isArray(body.requests) ? body.requests : []
            for (const req of list) {
              if (!alive) return
              busy = true
              try {
                await runHandoff(runtimeCtx, sessionId, req.kind)
              } catch (err) {
                // 交接失败不打断进度条
                console.warn('[context-meter] handoff failed', err)
              } finally {
                busy = false
              }
            }
          } catch {
            // 轮询失败静默
          }
        }

        const timer = window.setInterval(tick, HANDOFF_POLL_MS)
        return () => {
          alive = false
          window.clearInterval(timer)
        }
      }, [sessionId])

      const backfillRunning = Boolean(
        backfill && (backfill.status === 'starting' || backfill.status === 'running'),
      )
      const backfillDone = Boolean(backfill && backfill.status === 'done')
      const showProgress = backfillRunning || backfillDone
      // 完成动画期间仍算「进行中」：状态文字保持「统计中」，「取消」按钮不消失。
      const inProgress = backfillRunning || finishing

      function clearProgressTimer() {
        if (progressTimer.current) {
          window.clearInterval(progressTimer.current)
          progressTimer.current = 0
        }
      }

      function stopProgress() {
        clearProgressTimer()
        if (hideTimer.current) {
          window.clearTimeout(hideTimer.current)
          hideTimer.current = 0
        }
        updateShown(0)
      }

      // 后端的扫描进度可能一步从 0 跳到 1；这里用本地定时器把展示值缓慢推到 90%，
      // 真实进度来了就覆盖，完成时再由 finishBackfill 用固定时长补满。
      function startProgress() {
        clearProgressTimer()
        updateShown(0)
        progressTimer.current = window.setInterval(() => {
          updateShown(advanceShownProgress(shownRef.current, 0))
        }, 100)
      }

      function cancelBackfill() {
        setFinishing(false)
        stopProgress()
        setBackfill(null)
      }

      function finishBackfill(jobId) {
        if (backfillTimer.current) {
          window.clearInterval(backfillTimer.current)
          backfillTimer.current = 0
        }
        clearProgressTimer()
        if (hideTimer.current) {
          window.clearTimeout(hideTimer.current)
          hideTimer.current = 0
        }
        setFinishing(true)
        setBackfill({ status: 'done', progress: 1, jobId })
        setRefresh((n) => n + 1)

        // 扫描往往几百毫秒就结束；按固定速度补到 100%，再停留 1 秒才消失。
        const from = shownRef.current
        const startedAt = Date.now()
        progressTimer.current = window.setInterval(() => {
          const value = finishProgressAt(from, Date.now() - startedAt)
          updateShown(value)
          if (value >= 100) {
            clearProgressTimer()
            setFinishing(false)
            hideTimer.current = window.setTimeout(() => {
              hideTimer.current = 0
              setBackfill(null)
            }, 1000)
          }
        }, 50)
      }

      function pollBackfill(jobId) {
        if (backfillTimer.current) window.clearInterval(backfillTimer.current)
        backfillTimer.current = window.setInterval(async () => {
          try {
            const res = await fetch(BACKFILL_ROUTE + '?jobId=' + encodeURIComponent(jobId), {
              cache: 'no-store',
              headers: { accept: 'application/json' },
            })
            const body = await res.json()
            if (!body || !body.ok) throw new Error((body && body.error) || '查询回填状态失败')
            if (body.status === 'done') {
              finishBackfill(jobId)
            } else if (body.status === 'error') {
              window.clearInterval(backfillTimer.current)
              backfillTimer.current = 0
              stopProgress()
              setBackfill({ status: 'error', progress: 0, error: body.error || '回填失败' })
            } else {
              setBackfill({
                status: body.status || 'running',
                progress: Number(body.progress) || 0,
                jobId,
              })
              updateShown(
                advanceShownProgress(shownRef.current, (Number(body.progress) || 0) * 100),
              )
            }
          } catch (err) {
            window.clearInterval(backfillTimer.current)
            backfillTimer.current = 0
            stopProgress()
            setBackfill({ status: 'error', progress: 0, error: errorText(err) })
          }
        }, 300)
      }

      function startBackfill() {
        if (!sessionId || backfillRunning) return
        if (backfillTimer.current) {
          window.clearInterval(backfillTimer.current)
          backfillTimer.current = 0
        }
        setBackfill({ status: 'starting', progress: 0 })
        startProgress()
        fetch(BACKFILL_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ sessionId }),
        })
          .then((res) => res.json())
          .then((body) => {
            if (!body || !body.ok) throw new Error((body && body.error) || '提交回填失败')
            if (body.status === 'done') {
              finishBackfill(body.jobId)
              return
            }
            setBackfill({
              status: body.status || 'running',
              progress: Number(body.progress) || 0,
              jobId: body.jobId,
            })
            pollBackfill(body.jobId)
          })
          .catch((err) => {
            stopProgress()
            setBackfill({ status: 'error', progress: 0, error: errorText(err) })
          })
      }

      const data = state.data
      // 只有自采缺历史、并且 cost-meter / billion-context 都没有这个会话数据时才提示。
      const migration = state.meta && state.meta.migration
      const showWarn =
        state.status === 'ok' &&
        Boolean(sessionId) &&
        (warnAlways() || tintConfig.forceWarn || Boolean(migration && migration.needed))
      if (state.status !== 'ok' || !data) {
        const reasons = {
          'no-session-id': '拿不到本会话 id',
          unavailable: '统计来源不可用（billion-context 未运行，cost-meter 账本不可读）',
          nodata: '两个来源都还没有这个会话的用量记录',
        }
        const tip =
          '累计输入统计暂不可用：' +
          (reasons[state.status] || reasons.nodata) +
          (state.meta && state.meta.error ? '\n' + state.meta.error : '') +
          '\n新对话在跑完第一轮之前没有记录，属正常。'
        return h(
          'span',
          { className: '__cm-host' },
          h(
            'span',
            { className: '__cm-pill __cm-idle', title: tip },
            h('span', { className: '__cm-label' }, '累计计费输入 Tokens'),
            h('span', { className: '__cm-track' }),
            h(
              'span',
              { className: '__cm-num' },
              '-- / ' + format(tintConfig.window > 0 ? tintConfig.window : DEFAULT_WINDOW),
            ),
          ),
        )
      }

      const limit = tintConfig.window > 0 ? tintConfig.window : DEFAULT_WINDOW
      const warnPct = clampPct(tintConfig.warn, 60)
      const dangerPct = clampPct(tintConfig.danger, 80)
      const warnTokens = (limit * warnPct) / 100
      const dangerTokens = (limit * dangerPct) / 100
      const input = Number(data.inputTokens) || 0
      const pctRaw = limit > 0 ? (input / limit) * 100 : 0
      const pct = Math.max(0, Math.min(100, pctRaw))
      const color = bodyColor(pct)
      const ctx = Number(data.contextTokens) || 0
      const win = Number(data.contextWindow) || 0
      const ctxPct = win > 0 ? ((ctx / win) * 100).toFixed(0) : '--'
      const sources = (data.source || '')
        .split('+')
        .filter(Boolean)
        .map((s) => SOURCE_LABEL[s] || s)
        .join(' + ')

      const tip = [
        '累计计费输入：' + input.toLocaleString('en-US') + ' tokens（' + pctRaw.toFixed(1) + '% / ' + format(limit) + '）',
        win > 0
          ? '上下文窗口占用：' + format(ctx) + ' / ' + format(win) + '（' + ctxPct + '%）'
          : '上下文窗口占用：本来源不提供',
        '本会话请求：' + (data.requests ?? 0) + ' 轮 · 折叠块：' + (data.blocks ?? 0),
        input >= dangerTokens
          ? '已达 ' + format(dangerTokens) + '：对话质量可能继续下降，建议把结论写进文件、新开对话续做。'
          : input >= warnTokens
            ? '已达 ' + format(warnTokens) + ' 预警点：每轮在回复开头报用量，每再涨 50M 报一次。'
            : '',
        '数据源：' + (sources || '未知') + '（每 ' + POLL_MS / 1000 + ' 秒刷新）',
      ]
        .filter(Boolean)
        .join('\n')

      return h(
        'span',
        { className: '__cm-host' },
        h(
          'span',
          { className: '__cm-pill', title: tip },
          h('span', { className: '__cm-label' }, '累计计费输入 Tokens'),
          h(
            'span',
            { className: '__cm-track' },
            h(
              'span',
              {
                className: '__cm-zone __cm-zone-green',
                style: zoneStyle(0, GREEN_ZONE_END, GREEN_COLOR),
              },
            ),
            h(
              'span',
              {
                className: '__cm-zone __cm-zone-warn',
                style: zoneStyle(warnPct, dangerPct, tintConfig.warnColor),
              },
            ),
            h(
              'span',
              {
                className: '__cm-zone __cm-zone-danger',
                style: zoneStyle(dangerPct, 100, tintConfig.dangerColor),
              },
            ),
            h(
              'span',
              {
                className: '__cm-fill',
                style: { width: pct + '%', backgroundColor: color },
              },
            ),
          ),
          h('span', { className: '__cm-num', style: { color } }, format(input) + ' / ' + format(limit)),
          h('span', { className: '__cm-sep', style: { color } }, '·'),
          h('span', { className: '__cm-num', style: { color } }, pctRaw.toFixed(1) + '%'),
        ),
        showWarn
          ? ReactDOM.createPortal(
              h(
                'div',
                {
                  className: '__cm-banner',
                  role: 'status',
                  style: { top: bannerTopPx + 'px' },
                  title: '当前统计只包含插件启用后新增的 tokens；点击「统计历史Tokens」会扫描该对话历史，把此前的 tokens 补进累计。',
                },
                h(WarnIcon, null),
                h('span', { className: '__cm-banner-text' }, WARN_TEXT + '：当前统计只包含插件启用后新增的 tokens'),
                showProgress
                  ? h(
                      'span',
                      {
                        className: '__cm-progress',
                        title: inProgress ? '正在扫描该对话的历史日志' : '回填完成',
                      },
                      h('span', { className: '__cm-banner-text' }, inProgress ? '统计中' : '完成'),
                      h(
                        'span',
                        { className: '__cm-progress-track' },
                        h('span', {
                          className: '__cm-progress-fill',
                          style: { width: Math.round(shownProgress) + '%' },
                        }),
                      ),
                      h('span', { className: '__cm-progress-pct' }, progressText(shownProgress / 100)),
                    )
                  : null,
                showProgress
                  ? inProgress
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: '__cm-banner-btn',
                          onClick: cancelBackfill,
                          title: '停止等待这次回填（已开始的扫描会在后台继续）',
                        },
                        '取消',
                      )
                    : null
                  : h(
                      'button',
                      {
                        type: 'button',
                        className: '__cm-banner-btn',
                        onClick: startBackfill,
                        title:
                          backfill && backfill.status === 'error'
                            ? backfill.error
                            : '扫描该对话历史，把此前的 tokens 补进累计',
                      },
                      backfill && backfill.status === 'error' ? '重试' : BACKFILL_LABEL,
                    ),
              ),
              document.body,
            )
          : null,
      )
    }

    // ---------------------------------------------------------------
    // 左侧栏会话标题着色
    //
    // 按上下文窗口占用率给左侧会话列表的标题上色：
    //   0–60%   保持原色
    //   60–80%  黄
    //   80%+    红（含 100% 以上）
    //
    // 侧栏没有可替换「标题」的槽位，只能在 sidebar.session.row.leading
    // 挂一个 display:none 的探针，再沿 DOM 向上找到行容器、给标题碎片
    // 设内联 color（带 !important）。占用率回落时把 color 还原。
    // ---------------------------------------------------------------

    const SIDEBAR_SLOT = 'sidebar.session.row.leading'
    const SIDEBAR_POLL_MS = 2500
    const SIDEBAR_STORE_MS = 6000
    const DEBUG_ROUTE = '/context-meter/debug'
    const CONTEXTS_ROUTE = '/context-meter/contexts'

    const TINT_ROUTE = '/context-meter/tint'
    const TINT_POLL_MS = 5000

    /** 「标记停用」状态：只是视觉标记，不碰会话内容。 */
    const DISABLED_ROUTE = '/context-meter/disabled'
    const DISABLED_POLL_MS = 5000
    const ROW_ACTION_SLOT = 'sidebar.workspaces.session.row.action'

    /** normalize 后的会话 id 集合；按钮与行着色共用。 */
    const disabledSet = new Set()

    /** 标记变化后通知所有按钮重渲染（同一会话可能有多个渲染实例）。 */
    const disabledListeners = new Set()

    function notifyDisabled() {
      for (const fn of disabledListeners) {
        try {
          fn()
        } catch {
          // 单个监听器异常不影响其它
        }
      }
    }

    async function toggleDisabled(sid) {
      if (!sid) return
      const next = !disabledSet.has(sid)
      if (next) disabledSet.add(sid)
      else disabledSet.delete(sid)
      notifyDisabled()
      try {
        const res = await fetch(DISABLED_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: sid, disabled: next }),
        })
        const body = await res.json()
        if (body && body.ok && Array.isArray(body.ids)) {
          disabledSet.clear()
          for (const id of body.ids) disabledSet.add(normId(id))
          notifyDisabled()
        }
      } catch {
        // 写失败就保留本地状态，下一次轮询会以 host 为准
      }
    }

    /**
     * 阈值配置。默认就是需求里的 60% / 80%；
     * 想临时验证效果可以改项目目录的 tint.json（例如降到 10 / 20），
     * 5 秒内就会生效，不需要重启 DSH。
     */
    const tintConfig = {
      warn: 60,
      danger: 80,
      window: DEFAULT_WINDOW,
      warnColor: '#e6a700',
      dangerColor: '#e5534b',
      forceWarn: false,
    }

    /** 全量会话用量缓存：normalize 后的 id -> 会话摘要。 */
    const sidebarStore = { byId: {}, at: 0 }

    /** 会话文件算出来的上下文占用：normalize 后的 id -> {used, window, pct}。 */
    const contextStore = { byId: {} }

    /** 需要向 host 拉取上下文占用的会话 id。 */
    const pendingIds = new Set()

    /** 统一 id：去掉 billion-context 的 session- 前缀并小写。 */
    const normId = (id) => String(id || '').trim().toLowerCase().replace(/^session-/, '')

    function lookupSession(id) {
      const key = normId(id)
      return key ? sidebarStore.byId[key] || null : null
    }

    /** 上过色的元素 -> 原始内联 color（空串表示原本没有内联色）。 */
    const tintedElements = new Map()

    /** 每个会话的行着色结果只上报一次，避免刷爆 debug.log。 */
    const tintDebugged = new Set()

    function sendDebug(payload) {
      try {
        fetch(DEBUG_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {})
      } catch {
        // 调试上报失败静默
      }
    }

    let rowProbed = false

    /** 首次挂载时把 DOM 祖先链上报一次，便于在没有 devtools 时定位结构。 */
    function probeRow(el, sid, props) {
      if (rowProbed || !el) return
      rowProbed = true
      const chain = []
      let node = el
      for (let i = 0; i < 10 && node; i += 1) {
        chain.push({
          i,
          tag: node.tagName,
          cls: String(node.className || '').slice(0, 100),
          kids: node.childElementCount,
          text: String(node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 48),
        })
        node = node.parentElement
      }
      sendDebug({
        kind: 'row-probe',
        sid: sid || '',
        propKeys: Object.keys(props || {}),
        chain,
      })
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-/i

    /** 从槽位 props 里取 sessionId。 */
    function sidOf(props) {
      if (!props) return ''
      const cands = [
        props.sessionId,
        props.session && props.session.sessionId,
        props.session && props.session.id,
        props.row && props.row.sessionId,
        props.item && props.item.sessionId,
        props.id,
      ]
      for (const c of cands) {
        if (typeof c === 'string' && UUID_RE.test(normId(c))) return normId(c)
      }
      return ''
    }

    /** 兜底：从 React fiber 的 props 上取 sessionId。 */
    function sidFromDom(el) {
      let node = el
      for (let i = 0; i < 8 && node; i += 1) {
        const keys = Object.keys(node).filter((k) => k.indexOf('__reactProps$') === 0)
        for (const k of keys) {
          const p = node[k]
          if (!p || typeof p !== 'object') continue
          const cands = [p.sessionId, p.session && p.session.sessionId, p.session && p.session.id]
          for (const c of cands) {
            if (typeof c === 'string' && UUID_RE.test(normId(c))) return normId(c)
          }
        }
        node = node.parentElement
      }
      return ''
    }

    /** 最后兜底：用行文本在已缓存的会话标题里找最长匹配。 */
    function sidByRowText(text) {
      const raw = String(text || '')
      if (!raw) return ''
      let best = ''
      let bestLen = 0
      for (const key of Object.keys(sidebarStore.byId)) {
        const title = sidebarStore.byId[key].title
        if (typeof title !== 'string' || title.length < 3) continue
        if (raw.indexOf(title) < 0) continue
        if (title.length > bestLen) {
          best = key
          bestLen = title.length
        }
      }
      return best
    }

    function clearUnder(root) {
      for (const [el, prev] of tintedElements) {
        // DOM 被 React 重建成新节点后，旧引用直接丢弃，避免无限增长
        if (!el.isConnected) {
          tintedElements.delete(el)
          continue
        }
        if (!root.contains(el)) continue
        if (prev) el.style.setProperty('color', prev)
        else el.style.removeProperty('color')
        tintedElements.delete(el)
      }
    }

    function setTint(el, color) {
      if (!tintedElements.has(el)) tintedElements.set(el, el.style.color || '')
      el.style.setProperty('color', color, 'important')
    }

    // ---- 「标记停用」的删除线 ----------------------------------------
    //
    // 需求：标题整条加删除线，但结尾的 "#N" 编号不划、只跟着变灰。
    // 不改 React 管理的文本节点结构（宿主重渲染会打乱 fiber），
    // 改用 background 渐变画线，再用 calc(100% - Npx) 把编号那截收回来，
    // N 由 canvas 按标题元素的实际字体量出来。

    /** 画过删除线/压暗的元素 -> 需要还原的 style 属性名。 */
    const struckElements = new Map()

    /** 把改过的属性名记到元素上，取消停用时逐个还原。 */
    function recordStyle(el, props) {
      const prev = struckElements.get(el)
      if (!prev) {
        struckElements.set(el, props.slice())
        return
      }
      const merged = prev.slice()
      for (const p of props) {
        if (merged.indexOf(p) < 0) merged.push(p)
      }
      struckElements.set(el, merged)
    }

    /**
     * 停用状态的「压暗」：直接把颜色乘一个系数，而不是用 filter。
     * 用 color 是为了让编号那一截可以完全不压暗——filter 会作用整个元素。
     */
    function darkenRgb(color, factor) {
      const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(String(color || ''))
      if (!m) return null
      const to = (v) => Math.max(0, Math.min(255, Math.round(Number(v) * factor)))
      return 'rgb(' + to(m[1]) + ',' + to(m[2]) + ',' + to(m[3]) + ')'
    }

    function dimNow(el) {
      const dim = darkenRgb(window.getComputedStyle(el).color, 0.62)
      if (dim) setTint(el, dim)
    }

    // ---- 编号 "#N" 保持原样 ------------------------------------------
    //
    // 需求：停用时正文压暗 + 加删除线，但结尾的 "#N" 保持原色、不划线。
    // 正文和编号原本在同一个文本节点里，没法分别设样式，所以在停用期间
    // 把标题临时拆成两个 span：.__cm-body（正文）和 .__cm-idx（编号）。
    // 取消停用时再合并回一个文本节点。
    // 这层 DOM 改动每轮都会自愈：React 重建标题后，下一个 tick 重新拆。

    const IDX_CLASS = '__cm-idx'
    const BODY_CLASS = '__cm-body'

    function unsplitTitles(root) {
      const nodes = root.querySelectorAll('.' + IDX_CLASS)
      for (const idx of nodes) {
        const parent = idx.parentElement
        if (!parent) continue
        parent.textContent = parent.textContent || ''
      }
    }

    /** 把 "xxx #1" 拆成两个 span；不含编号则返回 null。 */
    function splitTitle(el) {
      try {
        const text = el.textContent || ''
        const m = /^(.*?)(\s*#\d+)\s*$/.exec(text)
        if (!m || !String(m[1] || '').trim()) return null

        el.textContent = ''
        const body = document.createElement('span')
        body.className = BODY_CLASS
        body.textContent = m[1]
        const idx = document.createElement('span')
        idx.className = IDX_CLASS
        idx.textContent = m[2]
        el.appendChild(body)
        el.appendChild(idx)
        return { body, idx }
      } catch {
        return null
      }
    }

    function strike(el) {
      el.style.setProperty('text-decoration', 'line-through', 'important')
      recordStyle(el, ['text-decoration'])
    }

    function clearStrikesUnder(root) {
      for (const [el, props] of struckElements) {
        if (!el.isConnected) {
          struckElements.delete(el)
          continue
        }
        if (!root.contains(el)) continue
        for (const p of props) el.style.removeProperty(p)
        struckElements.delete(el)
      }
    }

    /** 行内的相对时间/状态文本，不上色。 */
    const TIME_RE = /^\d+\s*(秒|分钟|小时|天|周|个月|年)$|^(刚刚|今天|昨天|前天)$/

    /**
     * 行内候选叶子元素缓存。React 复用会话行时行结构通常不变，
     * 每轮 tick 不必再 querySelectorAll('*') 全量扫描。
     * 行被重建（旧节点断开）时自动重新收集。
     */
    const leafCache = new WeakMap()

    function leavesOf(root) {
      const cached = leafCache.get(root)
      if (cached && cached.length > 0 && cached.every((el) => el.isConnected)) return cached
      const list = []
      for (const item of root.querySelectorAll('*')) {
        if (item.childElementCount > 0) continue
        const text = String(item.textContent || '').trim()
        if (!text) continue
        if (TIME_RE.test(text)) continue
        list.push(item)
      }
      leafCache.set(root, list)
      return list
    }

    /** 从探针向上找会话行容器：debug.log 的 row-probe 记录显示 class 里带 sessionRow。 */
    function rowRoot(el) {
      if (el && typeof el.closest === 'function') {
        const direct = el.closest('[class*="sessionRow"]')
        if (direct) return direct
      }
      let node = el
      for (let i = 0; i < 8 && node; i += 1) {
        if (node.nodeType === 1 && /sessionRow/.test(String(node.className || ''))) return node
        node = node.parentElement
      }
      return null
    }

    /**
     * 给一行会话标题上色。
     * 每轮都先把本行还原成原色再按需重画，避免「一次上色后再也清不掉」的残留。
     */
    function paintRow(el, title, pct, disabled) {
      if (!el) return null

      let target = rowRoot(el)
      if (!target) {
        const needle = String(title || '').trim()
        if (!needle) return null
        let node = el
        for (let i = 0; i < 10 && node; i += 1) {
          if (String(node.textContent || '').indexOf(needle) >= 0) {
            if (node.querySelectorAll('*').length > 80) return null
            target = node
            break
          }
          node = node.parentElement
        }
      }
      if (!target) return null

      // 先还原本行所有曾上色的元素，保证是「从干净状态重画」
      // 拆过的标题也先合并回去，避免每轮重复拆
      unsplitTitles(target)
      clearUnder(target)
      clearStrikesUnder(target)

      // 停用状态：正文压暗 + 删除线；编号 "#N" 保持原色、不压暗、不划线。
      if (disabled) {
        const offHits = leavesOf(target)
        const baseColor =
          pct >= tintConfig.danger
            ? tintConfig.dangerColor
            : pct >= tintConfig.warn
              ? tintConfig.warnColor
              : ''
        for (const item of offHits) {
          const parts = splitTitle(item)
          if (parts) {
            if (baseColor) setTint(parts.body, baseColor)
            dimNow(parts.body)
            strike(parts.body)
            // 编号保持原样
            if (baseColor) setTint(parts.idx, baseColor)
          } else {
            if (baseColor) setTint(item, baseColor)
            dimNow(item)
            strike(item)
          }
        }
        return { pct, hits: offHits.length, disabled: true, color: baseColor || 'inherit' }
      }

      if (!(pct >= tintConfig.warn)) {
        return { pct, hits: 0, cleared: true }
      }

      const color = pct >= tintConfig.danger ? tintConfig.dangerColor : tintConfig.warnColor
      const hits = leavesOf(target)

      for (const item of hits) setTint(item, color)
      return { pct, hits: hits.length, color, kids: target.querySelectorAll('*').length }
    }

    function RowTint(props) {
      const ref = React.useRef(null)
      const latest = React.useRef(props)
      const tickRef = React.useRef(null)
      latest.current = props
      const sidProp = sidOf(props)

      // 停用标记一变就立刻重画，不必等下一个 2.5 秒轮询。
      React.useEffect(() => {
        const bump = () => {
          if (tickRef.current) tickRef.current()
        }
        disabledListeners.add(bump)
        return () => {
          disabledListeners.delete(bump)
        }
      }, [])

      React.useEffect(() => {
        let alive = true

        const tick = () => {
          if (!alive) return
          const el = ref.current
          if (!el) return

          let sid = sidOf(latest.current) || sidProp
          if (!sid) sid = sidFromDom(el)
          if (!sid) {
            let node = el
            for (let i = 0; i < 4 && node; i += 1) {
              const text = String(node.textContent || '').replace(/\s+/g, ' ').trim()
              if (text && text.length < 160) {
                const guess = sidByRowText(text)
                if (guess) {
                  sid = guess
                  break
                }
              }
              node = node.parentElement
            }
          }

          probeRow(el, sid, latest.current)
          if (!sid) return

          // 与顶部进度条同一口径：累计计费输入 / 上限（默认 500M）。
          // 不是模型窗口占用率——窗口占用普遍只有 15%~50%，永远到不了 60%。
          const entry = lookupSession(sid)
          const used = entry ? Number(entry.inputTokens) || 0 : 0
          const win = tintConfig.window > 0 ? tintConfig.window : DEFAULT_WINDOW
          const pct = win > 0 ? (used / win) * 100 : 0
          const title = (entry && entry.title) || readTitle(runtimeCtx, sid) || ''
          const result = paintRow(el, title, pct, disabledSet.has(sid))

          if (!tintDebugged.has(sid)) {
            tintDebugged.add(sid)
            sendDebug({
              kind: 'tint',
              sid,
              title,
              used,
              window: win,
              pct: Math.round(pct * 10) / 10,
              warn: tintConfig.warn,
              danger: tintConfig.danger,
              result: result || null,
            })
          }
        }

        tick()
        tickRef.current = tick
        const timer = window.setInterval(tick, SIDEBAR_POLL_MS)
        return () => {
          alive = false
          window.clearInterval(timer)
        }
      }, [sidProp])

      return h('span', { ref, style: { display: 'none' }, 'aria-hidden': 'true' })
    }

    /**
     * 会话行尾的「∅」按钮：切换该对话的「标记停用」状态。
     * 只改视觉，不碰会话内容。
     */
    function DisableToggle(props) {
      const ref = React.useRef(null)
      const probedRef = React.useRef(false)
      const [, force] = React.useReducer((n) => n + 1, 0)
      const [fallbackSid, setFallbackSid] = React.useState('')

      React.useEffect(() => {
        disabledListeners.add(force)
        return () => {
          disabledListeners.delete(force)
        }
      }, [])

      const sid = sidOf(props) || fallbackSid

      React.useEffect(() => {
        if (sid) return
        const el = ref.current
        if (!el) return
        const guess = sidFromDom(el)
        if (guess) setFallbackSid(guess)
      })

      // 首次挂载上报一次行尾按钮区的结构，便于确认「…」和本按钮的相对位置。
      React.useEffect(() => {
        if (probedRef.current) return
        const el = ref.current
        if (!el || !el.parentElement) return
        probedRef.current = true
        const parent = el.parentElement
        sendDebug({
          kind: 'action-probe',
          parent: {
            tag: parent.tagName,
            cls: String(parent.className || '').slice(0, 120),
            kids: parent.childElementCount,
          },
          siblings: Array.from(parent.children).map((c) => ({
            tag: c.tagName,
            cls: String(c.className || '').slice(0, 90),
            text: String(c.textContent || '').trim().slice(0, 16),
            title: String((c.getAttribute && c.getAttribute('title')) || '').slice(0, 16),
            self: c === el,
          })),
        })
      }, [])

      if (!sid) return h('span', { ref, style: { display: 'none' }, 'aria-hidden': 'true' })

      const on = disabledSet.has(sid)
      const label = on ? '取消停用' : '标记停用'
      return h(
        'button',
        {
          ref,
          type: 'button',
          className: '__cm-off' + (on ? ' __cm-off-on' : ''),
          title: label,
          'aria-label': label,
          'aria-pressed': on ? 'true' : 'false',
          'data-cm-off': sid,
          onClick: (e) => {
            e.preventDefault()
            e.stopPropagation()
            toggleDisabled(sid)
          },
        },
        // 「禁止」符号：圆圈 + 斜杠，和 ∅ 同一个意思但画得更大更清楚。
        h(
          'svg',
          {
            viewBox: '0 0 16 16',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.7,
            strokeLinecap: 'round',
            'aria-hidden': 'true',
            focusable: 'false',
          },
          h('circle', { cx: 8, cy: 8, r: 6.1 }),
          h('line', { x1: 3.7, y1: 12.3, x2: 12.3, y2: 3.7 }),
        ),
      )
    }

    // 测试钩子：让冒烟脚本能直接验证标题递增规则。
    Meter.nextTitle = nextTitle
    Meter.helpers = {
      format,
      clampPct,
      zoneStyle,
      isHexColor,
      hexToRgba,
      bodyColor,
      buildBootstrapPrompt,
      greenZone: () => zoneStyle(0, GREEN_ZONE_END, GREEN_COLOR),
      warnText: () => WARN_TEXT,
      backfillLabel: () => BACKFILL_LABEL,
      progressText,
      advanceShownProgress,
      finishProgressAt,
      bannerTop,
    }
    RowTint.derive = { sidOf, normId, paintRow }
    DisableToggle.derive = { sidOf, toggleDisabled, disabledSet }

    return {
      inject: ['slots'],
      apply(ctx) {
        runtimeCtx = ctx
        ctx.effect(() => {
          const el = document.createElement('style')
          el.setAttribute('data-context-meter', '')
          el.textContent = CSS
          document.head.appendChild(el)
          return () => el.remove()
        }, 'context-meter: styles')

        // order 2：紧跟 cost-meter-statistics(1) 之后、subagent-catalog(10) 之前，
        // 即「费用明细」右侧、「x 个子智能体」左侧。
        ctx.slots.inject('conversation.session.header.actions', () =>
          ctx.slots.register(
            { name: 'conversation.session.header.actions', id: 'context-meter', order: 2 },
            Meter,
          ),
        )

        // 左侧栏标题着色需要全量会话的窗口占用率，单独维护一份缓存。
        ctx.effect(() => {
          let alive = true
          const refresh = async () => {
            try {
              const res = await fetch(ROUTE, {
                cache: 'no-store',
                headers: { accept: 'application/json' },
              })
              const body = await res.json()
              if (!alive || !body || !Array.isArray(body.sessions)) return
              if (body.paths && body.paths.globalAgents) globalPaths.globalAgents = body.paths.globalAgents
              const byId = {}
              for (const item of body.sessions) {
                if (!item || !item.id) continue
                byId[normId(item.id)] = item
              }
              sidebarStore.byId = byId
              sidebarStore.at = Date.now()
            } catch {
              // 刷新失败保留旧缓存
            }
          }
          refresh()
          const timer = window.setInterval(refresh, SIDEBAR_STORE_MS)
          return () => {
            alive = false
            window.clearInterval(timer)
          }
        }, 'context-meter: sidebar stats')

        // 阈值配置：改项目目录的 tint.json 即可热调，不必重启 DSH。
        ctx.effect(() => {
          let alive = true
          const refresh = async () => {
            try {
              const res = await fetch(TINT_ROUTE, {
                cache: 'no-store',
                headers: { accept: 'application/json' },
              })
              const body = await res.json()
              if (!alive || !body || !body.ok) return
              if (Number.isFinite(Number(body.warn))) tintConfig.warn = Number(body.warn)
              if (Number.isFinite(Number(body.danger))) tintConfig.danger = Number(body.danger)
              if (Number.isFinite(Number(body.window)) && Number(body.window) > 0) {
                tintConfig.window = Number(body.window)
              }
              if (isHexColor(body.warnColor)) tintConfig.warnColor = body.warnColor
              if (isHexColor(body.dangerColor)) tintConfig.dangerColor = body.dangerColor
              tintConfig.forceWarn = body.forceWarn === true
            } catch {
              // 拉不到就沿用当前阈值
            }
          }
          refresh()
          const timer = window.setInterval(refresh, TINT_POLL_MS)
          return () => {
            alive = false
            window.clearInterval(timer)
          }
        }, 'context-meter: tint config')

        ctx.slots.inject(SIDEBAR_SLOT, () =>
          ctx.slots.register(
            { name: SIDEBAR_SLOT, id: 'context-meter-sidebar', order: 999 },
            RowTint,
          ),
        )

        // 行尾的「∅ 标记停用」按钮。该槽位的按钮渲染在「…」之后，
        // 用 CSS 负向偏移把它挪到「…」左侧。
        ctx.slots.inject(ROW_ACTION_SLOT, () =>
          ctx.slots.register(
            { name: ROW_ACTION_SLOT, id: 'context-meter-disable', order: -100 },
            DisableToggle,
          ),
        )

        // 停用标记：启动拉一次，之后定时同步（host 侧 /handoff 也会写）。
        ctx.effect(() => {
          let alive = true
          const refresh = async () => {
            try {
              const res = await fetch(DISABLED_ROUTE, {
                cache: 'no-store',
                headers: { accept: 'application/json' },
              })
              const body = await res.json()
              if (!alive || !body || !body.ok || !Array.isArray(body.ids)) return
              disabledSet.clear()
              for (const id of body.ids) disabledSet.add(normId(id))
              notifyDisabled()
            } catch {
              // 拉不到就保留当前状态
            }
          }
          refresh()
          const timer = window.setInterval(refresh, DISABLED_POLL_MS)
          return () => {
            alive = false
            window.clearInterval(timer)
          }
        }, 'context-meter: disabled state')

        // 行组件登记需要的 sessionId，这里统一批量向 host 取上下文占用。
        ctx.effect(() => {
          let alive = true
          const pull = async () => {
            const ids = [...pendingIds]
            pendingIds.clear()
            if (ids.length === 0) return
            try {
              const res = await fetch(
                CONTEXTS_ROUTE + '?ids=' + encodeURIComponent(ids.join(',')),
                { cache: 'no-store', headers: { accept: 'application/json' } },
              )
              const body = await res.json()
              if (!alive || !body || !body.ok || !body.items) return
              for (const key of Object.keys(body.items)) {
                contextStore.byId[key] = body.items[key]
              }
            } catch {
              // 拉取失败保留旧值，下一轮再试
            }
          }
          const timer = window.setInterval(pull, SIDEBAR_POLL_MS)
          return () => {
            alive = false
            window.clearInterval(timer)
          }
        }, 'context-meter: sidebar contexts')
      },
    }
  },
})
