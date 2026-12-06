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
    const { Button, SegmentedControl, Switch } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    /** 配置拉不到时的兜底上限：500M（十进制，token 计数口径）。 */
    const DEFAULT_WINDOW = 500 * 1000 * 1000
    const POLL_MS = 4000

    /** 刷新频率可选项（毫秒）。 */
    const POLL_MS_VALUES = [2000, 4000, 6000, 10000]
    const ROUTE = '/context-meter/stats'
    const HANDOFF_ROUTE = '/context-meter/handoff'
    /** 交接：计划档位走 flash-presets 的 /api/plan-mode/state，由 host 端转发。 */
    const HANDOFF_PLAN_ROUTE = '/context-meter/handoff-plan'
    /** 交接：权限预设由 host 端套用。 */
    const HANDOFF_PERMISSION_ROUTE = '/context-meter/handoff-permission'
    /** 交接：读 / 写旧对话的工作模式（agentPreset），新对话要继承。 */
    const HANDOFF_AGENT_PRESET_ROUTE = '/context-meter/handoff-agent-preset'
    /** 交接词里的权限值只认白名单，防 Markdown 格式被当成预设名。 */
    const PERMISSION_PRESETS = ['read-only', 'workspace-write', 'danger-full-access', 'auto']
    /** 交接：读回交接词里写的权限与工作模式。 */
    const HANDOFF_DOC_ROUTE = '/context-meter/handoff-doc'
    /** 交接：确认后才真正改计划/权限；取消只清前端状态。 */
    const HANDOFF_START_ROUTE = '/context-meter/handoff-start'
    const HANDOFF_CANCEL_ROUTE = '/context-meter/handoff-cancel'
    /** 交接失败卡片：日志路径与「打开日志目录」。 */
    const HANDOFF_LOG_ROUTE = '/context-meter/handoff-log'
    const HANDOFF_OPEN_LOG_ROUTE = '/context-meter/handoff-open-log'
    const BACKFILL_ROUTE = '/context-meter/backfill'
    /** 交接请求轮询间隔。 */
    const HANDOFF_POLL_MS = 1500

    const CSS = `
.__cm-host{display:inline-flex;align-items:center;min-width:0}
.__cm-ver{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;
  background:rgba(128,128,128,.12);font-size:12px;line-height:16px;color:inherit;opacity:.9;
  white-space:nowrap;font-variant-numeric:tabular-nums}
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
/* 停用行：由 paintRow 在会话行根元素上写 data-cm-off 属性驱动，整行压暗并划线。
   不用内联样式，避免输出中 React 重建标题节点时被覆盖。 */
[data-cm-off="1"]{opacity:.6}
[data-cm-off="1"] *{text-decoration:line-through !important}
/* 交接弹窗：确认 / 执行中 / 成功 / 失败四态，横向居中、纵向贴着输入框或任务面板上沿。 */
.__cm-hd{position:fixed;left:50%;transform:translateX(-50%);z-index:950;
  width:max-content;min-width:200px;max-width:calc(100vw - 24px);display:flex;flex-direction:column;gap:6px;
  padding:8px 12px;border-radius:8px;background:rgba(43,36,24,.96);
  border:1px solid rgba(230,167,0,.55);color:#e6a700;font-size:13px;line-height:20px;
  box-shadow:0 6px 24px rgba(0,0,0,.35);pointer-events:auto}
.__cm-hd-line{text-align:center;white-space:normal;word-break:break-word}
.__cm-hd-task{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.__cm-hd-head{display:flex;align-items:center;justify-content:center;gap:6px}
.__cm-hd-title{font-size:13px;font-weight:600;color:#e6a700}
.__cm-hd-muted{color:rgba(230,167,0,.75)}
.__cm-hd-actions{display:flex;justify-content:center;gap:14px}
.__cm-hd-btn{background:transparent;border:0;padding:0;font:inherit;font-size:13px;
  line-height:20px;cursor:pointer;color:inherit}
.__cm-hd-btn-ok{color:#3fb950}
.__cm-hd-btn-ok:hover{text-decoration:underline}
.__cm-hd-btn-cancel{color:#e5534b}
.__cm-hd-btn-cancel:hover{text-decoration:underline}
.__cm-hd-btn-warn{color:#e6a700}
.__cm-hd-btn-warn:hover{text-decoration:underline}
.__cm-hd-progress{height:4px;border:1px solid #e6a700;border-radius:1px;background:#1c1c1c;overflow:hidden}
.__cm-hd-progress-track{position:relative;height:100%;overflow:hidden}
.__cm-hd-progress-block{position:absolute;top:0;bottom:0;left:-18%;width:18%;background:#ffffff;
  border-radius:1px;animation:__cm-hd-slide 1.1s linear infinite}
@keyframes __cm-hd-slide{0%{left:-18%}100%{left:100%}}
.__cm-hd-fillbar{position:absolute;inset:0;background:#e6a700}
.__cm-hd-progress-done{background:#2ea043}
.__cm-hd-progress-fail{background:#d9534f}
.__cm-settings{margin-top:20px;padding:16px;background:#161616;border:1px solid #2a2a2a;border-radius:8px;display:flex;flex-direction:column;gap:4px}
.__cm-settings-diagnostic{font-size:12px;color:#e6a700;padding:8px 0;border-top:1px solid #222}
.__cm-settings-head{display:flex;flex-direction:column;gap:2px;margin-bottom:6px}
.__cm-settings-title{font-size:14px;font-weight:600;color:#e8e8e8}
.__cm-settings-sub{font-size:11px;color:#9a9a9a}
.__cm-setting{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:7px 0;border-top:1px solid #222}
.__cm-setting-label{display:flex;flex-direction:column;gap:2px;font-size:12px;color:#d8d8d8}
.__cm-setting-hint{font-size:11px;color:#8a8a8a}
.__cm-setting-ctl{display:flex;align-items:center;gap:8px;flex:none}
.__cm-setting-ctl select,.__cm-setting-ctl input[type=number]{background:#1e1e1e;color:#e8e8e8;border:1px solid #3a3a3a;border-radius:4px;font-size:12px;padding:3px 6px}
.__cm-setting-ctl input[type=number]{width:78px}
.__cm-setting-ctl input[type=checkbox]{width:16px;height:16px;accent-color:#e6a700}
.__cm-settings-foot{display:flex;align-items:center;gap:12px;margin-top:6px}
.__cm-settings-save{background:#e6a700;color:#151515;border:0;border-radius:4px;font-size:12px;font-weight:600;padding:5px 14px;cursor:pointer}
.__cm-settings-save:disabled{opacity:.5;cursor:default}
.__cm-settings-reset{background:rgba(229,83,75,.16);color:#e5534b;border:1px solid rgba(229,83,75,.4);border-radius:4px;font-size:12px;font-weight:600;padding:5px 14px;cursor:pointer}
.__cm-settings-reset:disabled{opacity:.5;cursor:default}
.__cm-settings-status{font-size:11px;color:#9a9a9a}
.__cm-settings-status.is-ok{color:#2ea043}
.__cm-settings-status.is-bad{color:#d9534f}
.__cm-range{display:flex;align-items:center;gap:8px;min-width:220px}
.__cm-range input[type=range]{flex:1;min-width:96px;appearance:none;-webkit-appearance:none;height:16px;background:transparent;cursor:pointer}
.__cm-range input[type=range]::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(to right,var(--dsw-alias-brand-primary,#3fb950) 0 var(--cm-fill,0%),var(--dsw-alias-bg-layer-3,#3a3a3a) var(--cm-fill,0%) 100%)}
.__cm-range input[type=range]::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:12px;height:12px;margin-top:-4px;border-radius:50%;background:#fff;border:2px solid var(--dsw-alias-brand-primary,#3fb950);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
.__cm-range input[type=range]::-moz-range-track{height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-3,#3a3a3a)}
.__cm-range input[type=range]::-moz-range-progress{height:4px;border-radius:2px;background:var(--dsw-alias-brand-primary,#3fb950)}
.__cm-range input[type=range]::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid var(--dsw-alias-brand-primary,#3fb950)}
.__cm-range input[type=number]{width:64px;box-sizing:border-box;font-size:11px;padding:2px 4px;text-align:right;border-radius:var(--dsw-radius-xs,4px);border:1px solid var(--dsw-alias-border-l4,#3a3a3a);background:var(--dsw-alias-bg-layer-2,#1e1e1e);color:var(--dsw-alias-label-primary,#e8e8e8)}
.__cm-range-unit{font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9a9a);white-space:nowrap}
.__cm-setting-block{align-items:flex-start}
.__cm-setting-block .__cm-setting-ctl{flex:1;min-width:0;flex-direction:column;align-items:stretch;gap:0}
.__cm-preview-col{width:100%}
.__cm-prompt-col{width:100%}
.__cm-preview{position:relative;width:100%;min-width:0;height:152px;margin:2px 0 4px}
.__cm-preview-track{display:flex;position:absolute;left:0;right:0;top:70px;height:10px;border-radius:5px;overflow:hidden;background:rgba(128,128,128,.30);box-shadow:inset 0 0 0 1px rgba(128,128,128,.18)}
.__cm-preview-seg{height:100%}
.__cm-thumb{position:absolute;top:84px;transform:translateX(-50%);display:flex;flex-direction:column-reverse;align-items:center;gap:1px;width:64px}
.__cm-thumb.is-up{top:0;height:70px;flex-direction:column;justify-content:flex-end}
.__cm-thumb-tri{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:10px solid #fff;cursor:grab;flex:none}
.__cm-thumb.is-up .__cm-thumb-tri{border-bottom:0;border-top:10px solid #fff}
.__cm-thumb-label{font-size:10px;color:var(--dsw-alias-label-tertiary,#9a9a9a);white-space:nowrap}
.__cm-thumb-box{display:flex;align-items:center;gap:2px}
.__cm-thumb-input{width:52px;font-size:11px;padding:1px 2px;text-align:center;background:var(--dsw-alias-bg-layer-2,#1e1e1e);color:var(--dsw-alias-label-primary,#e8e8e8);border:1px solid var(--dsw-alias-border-l4,#3a3a3a);border-radius:var(--dsw-radius-xs,4px)}
.__cm-thumb-unit{font-size:10px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}
.__cm-setting.is-disabled{opacity:.5;pointer-events:none}
.__cm-update{display:flex;align-items:center;gap:8px}
.__cm-update-err{font-size:12px;color:var(--dsw-alias-state-error-primary,#e5534b)}
.__cm-settings-group{margin:16px 2px 2px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l4,rgba(255,255,255,.08));font-size:12px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary,#8a8f98)}
.__cm-action-seg{display:flex;gap:6px;flex-wrap:wrap}
.__cm-action-btn{background:rgba(255,255,255,.04);border:1px solid #333;color:#cfcfcf;border-radius:4px;font-size:12px;padding:5px 12px;cursor:pointer}
.__cm-action-btn.is-on{background:rgba(230,167,0,.18);border-color:rgba(230,167,0,.55);color:#f0c05a}
.__cm-action-btn.is-archive.is-on{background:rgba(229,83,75,.18);border-color:rgba(229,83,75,.55);color:#f08a84}
.__cm-action-btn:disabled{opacity:.4;cursor:not-allowed}
.__cm-settings-actions{display:flex;gap:8px;margin-top:2px}
.__cm-action-btn.is-save{background:var(--dsw-alias-brand-primary,#3fb950);border-color:var(--dsw-alias-brand-primary,#3fb950);color:#0f1a12;font-weight:600}
.__cm-action-btn.is-save.is-saved{background:#2ea043;border-color:#2ea043;color:#fff}
.__cm-action-btn.is-reset{background:rgba(229,83,75,.16);border-color:rgba(229,83,75,.4);color:#e5534b}
.__cm-skeleton{height:28px;border-radius:4px;background:linear-gradient(90deg,#1c1c1c 25%,#262626 37%,#1c1c1c 63%);background-size:400% 100%;animation:__cm-skeleton 1.2s ease infinite}
@keyframes __cm-skeleton{0%{background-position:100% 50%}100%{background-position:0 50%}}
.__cm-color{display:flex;align-items:center;gap:6px}
.__cm-color input[type=color]{width:28px;height:22px;padding:0;border:1px solid var(--dsw-alias-border-l4,#3a3a3a);border-radius:4px;background:transparent}
.__cm-color-hex{font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}
.__cm-prompt-row{margin-top:8px}
.__cm-prompt-label{font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9a9a);margin-bottom:4px}
.__cm-handoff-seg.is-archive [aria-checked="true"]{background:rgba(229,83,75,.20);border-color:rgba(229,83,75,.6);color:#f08a84}
.__cm-prompt{width:100%;box-sizing:border-box;background:#101010;border:1px solid #333;border-radius:4px;color:#ddd;font-size:12px;line-height:1.5;padding:6px 8px;resize:vertical;margin-top:6px;min-height:96px}
.__cm-prompt:disabled{opacity:.5}
.__cm-prompt-block > .__cm-setting-label{flex:0 0 168px;min-width:132px}
.__cm-prompt-two-col{display:flex;gap:14px;align-items:flex-start}
.__cm-prompt-side{flex:0 0 150px;min-width:132px;display:flex;flex-direction:column;gap:3px}
.__cm-prompt-main{flex:1;min-width:0}
.__cm-prompt-vars{display:flex;flex-direction:column;gap:3px;margin-top:4px;padding-top:5px;border-top:1px dashed #2a2a2a}
.__cm-prompt-var{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:#8a8a8a;white-space:nowrap}
.__cm-prompt-fixed{margin:0;width:100%;box-sizing:border-box;background:#181818;border:1px solid #2e2e2e;border-radius:4px;color:#b9b9b9;font-size:12px;line-height:1.55;padding:8px 10px;white-space:pre-wrap;word-break:break-word;font-family:inherit}
.__cm-prompt-legacy{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;padding:6px 8px;background:rgba(230,167,0,.1);border:1px solid rgba(230,167,0,.35);border-radius:4px;font-size:11px;color:#e6c06a}
.__cm-prompt-legacy .__cm-action-btn{padding:2px 8px;font-size:11px}
.__cm-prompt-custom-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:2px;padding-bottom:8px;border-bottom:1px dashed #2a2a2a}
.__cm-prompt-badge{display:inline-block;padding:1px 6px;border-radius:9px;font-size:10px;line-height:1.6;color:#6fb6ff;background:rgba(74,158,255,.14);border:1px solid rgba(74,158,255,.4);white-space:nowrap}
.__cm-prompt-custom-hint{font-size:11px;color:#8a8a8a}
.__cm-source{display:flex;align-items:center;gap:8px}
.__cm-source-warn{color:#e6a700;font-size:11px}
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

    /**
     * 等新对话完成第一次输出：先等到 running=true，再等到 running=false。
     * 用于「首次输出结束后」再改名、把权限收紧到工作区内。
     */
    async function waitFirstReply(ctx, sessionId, timeoutMs) {
      const sessions = ctx.get('sessions')
      let ref = null
      try {
        ref = sessions.retain(sessionId, { source: 'controllerOperation' })
        const binding = ref && ref.ready ? await ref.ready : ref
        if (!binding || !binding.session) return false
        const deadline = Date.now() + timeoutMs
        let started = false
        while (Date.now() < deadline) {
          await sleep(500)
          let snap = null
          try {
            snap = binding.session.getSnapshot()
          } catch {
            return false
          }
          if (!snap) return false
          if (snap.running) started = true
          if (started && !snap.running && snap.awaitingFirstTurn !== true) return true
        }
        return false
      } catch {
        return false
      } finally {
        if (ref && typeof ref.release === 'function') ref.release()
      }
    }

    /** POST 交接小工具；失败返回 null，调用方自己降级。 */
    async function postHandoff(path, payload) {
      try {
        const res = await fetch(path, {
          method: 'POST',
          cache: 'no-store',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(payload),
        })
        return (await res.json()) || null
      } catch {
        return null
      }
    }

    /** 把某个对话设成 off / light / full；host 端会同时切原生的 /plan。 */
    async function setPlanTierClient(sessionId, tier) {
      const body = await postHandoff(HANDOFF_PLAN_ROUTE, { sessionId, tier })
      const ok = !!(body && body.ok)
      if (!ok) reportHandoffFailure('plan', (body && body.reason) || tier || 'request-failed')
      return ok
    }

    /** 套权限预设；新对话刚建时 host 可能还没就绪，失败就小步重试。 */
    async function setPermissionPreset(sessionId, preset, timeoutMs) {
      const deadline = Date.now() + (Number(timeoutMs) || 0)
      for (;;) {
        const body = await postHandoff(HANDOFF_PERMISSION_ROUTE, { sessionId, preset })
        if (body && body.ok) return true
        if (Date.now() >= deadline) {
          reportHandoffFailure('permission', (body && body.reason) || preset || 'request-failed')
          return false
        }
        await sleep(300)
      }
    }

    /** 交接失败写进 debug.log 并在控制台留痕；静默失败很难排查。 */
    function reportHandoffFailure(step, reason) {
      console.warn('[context-meter] handoff ' + step + ' failed: ' + String(reason || ''))
      postHandoff('/context-meter/debug', {
        kind: 'handoff',
        step: String(step || ''),
        ok: false,
        reason: String(reason || '').slice(0, 300),
      })
    }

    /** 读交接词里写的「执行 handoff 时的权限 / 工作模式」。 */
    async function readHandoffDoc(filePath) {
      try {
        const res = await fetch(
          HANDOFF_DOC_ROUTE + '?path=' + encodeURIComponent(filePath),
          { cache: 'no-store', headers: { accept: 'application/json' } },
        )
        const body = await res.json()
        if (body && body.ok) return body
        reportHandoffFailure('doc', (body && body.error) || 'non-ok')
        return null
      } catch (err) {
        reportHandoffFailure('doc', (err && err.message) || 'fetch-failed')
        return null
      }
    }

    /** 会话快照里的工作模式：优先 projectionValues.agentPreset，兼容旧的顶层字段。 */
    function agentPresetOfSnapshot(byId, sessionId) {
      const row = byId && byId[sessionId]
      if (!row) return ''
      const projected = row.projectionValues && row.projectionValues.agentPreset
      if (typeof projected === 'string' && projected) return projected
      if (typeof row.agentPreset === 'string' && row.agentPreset) return row.agentPreset
      return ''
    }

    /** 把交接词里的权限值清洗成合法预设名；不在白名单内返回空串。 */
    function normalizePreset(value) {
      const cleaned = String(value || '')
        .replace(/[`*_~]/g, '')
        .replace(/^[\s\-*>•]+/, '')
        .replace(/[。．.：:，,；;]+$/g, '')
        .trim()
      return PERMISSION_PRESETS.includes(cleaned) ? cleaned : ''
    }

    /** 从 host 读会话的工作模式；读不到返回空串。 */
    async function readAgentPreset(sessionId) {
      try {
        const res = await fetch(
          HANDOFF_AGENT_PRESET_ROUTE + '?sessionId=' + encodeURIComponent(sessionId),
          { cache: 'no-store', headers: { accept: 'application/json' } },
        )
        const body = await res.json()
        return body && body.ok && typeof body.preset === 'string' ? body.preset : ''
      } catch {
        return ''
      }
    }

    /** 给新对话补设工作模式；agent 未就绪时小步重试，失败只记录、不阻塞交接。 */
    async function setAgentPreset(sessionId, preset, timeoutMs) {
      const deadline = Date.now() + (Number(timeoutMs) || 0)
      for (;;) {
        const body = await postHandoff(HANDOFF_AGENT_PRESET_ROUTE, { sessionId, preset })
        if (body && body.ok) return true
        if (Date.now() >= deadline) {
          reportHandoffFailure('agent-preset', (body && body.reason) || preset || 'request-failed')
          return false
        }
        await sleep(300)
      }
    }

    // ---- 交接提示词：只读固定头 + 可编辑段（空 = 用默认段）----

    /** 变量对照：[/name] 为新写法，legacy 是旧版 {xxx} 占位符。 */
    const HANDOFF_VARS = {
      path: { legacy: 'filePath', desc: '交接文件绝对路径' },
      title: { legacy: 'title', desc: '新会话标题' },
      mode: { legacy: 'agentPreset', desc: '工作模式' },
      permission: { legacy: 'permission', desc: '执行权限预设' },
      cwd: { legacy: 'cwd', desc: '工作目录' },
      agents: { legacy: 'globalAgents', desc: '全局 AGENTS 文件路径' },
    }

    /** 替换 [/name] 与旧 {xxx}；缺省值按空串处理。 */
    function applyHandoffVars(text, values) {
      let out = String(text || '')
      for (const [name, meta] of Object.entries(HANDOFF_VARS)) {
        const value = values[name] == null ? '' : String(values[name])
        out = out.split('[/' + name + ']').join(value)
        if (meta.legacy) out = out.split('{' + meta.legacy + '}').join(value)
      }
      return out
    }

    /** 旧版整段自定义（含固定头）的识别特征。 */
    function isLegacyWholePrompt(text) {
      const s = String(text || '')
      return (
        s.includes('请把本次对话的工作交接内容写成一份 Markdown 文档') ||
        s.includes('这是一个从上一个对话接续的新对话')
      )
    }

    /** 固定头里可选变量为空时整行省略（如没有标题就不写标题行）。 */
    function fillFixedPrompt(fixed, values, optional) {
      const names = Array.isArray(optional) ? optional : []
      const kept = String(fixed || '')
        .split('\n')
        .filter((line) => !names.some((name) => !values[name] && line.includes('[/' + name + ']')))
      return applyHandoffVars(kept.join('\n'), values)
    }

    /** 旧对话提示词的固定头：路径由程序填入，配置卡里只读。 */
    const HANDOFF_OLD_FIXED = [
      '请把本次对话的工作交接内容写成一份 Markdown 文档，保存到这个绝对路径：',
      '[/path]',
    ].join('\n')

    /** 旧对话可编辑段（「要求」）的默认值。 */
    const HANDOFF_OLD_BODY_DEFAULT = [
      '要求：',
      '1. 正文用中文，Markdown 格式；第一行写成「# 工作交接：<本次对话的标题>」。',
      '2. 至少包含：当前任务与目标、已完成的工作、修改过的文件（写完整绝对路径）、关键决策与原因、未完成事项与下一步、需要注意的约定或风险。',
      '3. 额外注明：下一个对话应继承的工作模式（标准 / PTC 计划 / 创造等；没有特别指定就写「与当前对话一致」）、项目的工作目录（绝对路径）、GitHub 与 npm 上的发布状态、当前版本号。',
      '4. 额外注明：执行 handoff 时的权限：[/permission]（值只写预设名本身，不要加粗、引号或句号）。',
      '5. 额外注明：工作模式：[/mode]（值只写模式名本身，不要加粗、引号或句号）。',
      '6. 只写确实发生在本次对话里的内容；不确定的标成「未确认」，不要编造。',
      '7. 如果目标目录还不存在，请先创建。',
      '8. 文件写完后，在你的回复最后单独一行输出：交接文件已生成：[/path]',
    ].join('\n')

    /** 新对话提示词的固定头：读取清单与第一轮纪律由程序给出，配置卡里只读。 */
    const HANDOFF_NEW_FIXED = [
      '这是一个从上一个对话接续的新对话。请先读取下面这些文件，了解当前状态，再开始工作：',
      '1. [/agents]',
      '2. [/cwd]/AGENTS.md（若存在）',
      '3. [/cwd]/README.md（若存在）',
      '4. [/cwd]/MEMORY/MEMORY.md（若存在）',
      '',
      '交接文件（上一个对话的工作总结）：',
      '[/path]',
      '',
      '你的会话标题将由系统命名为「[/title]」。',
      '继承的工作模式：[/mode]（没有特别说明就与上一个对话保持一致）。',
      '本轮（第一轮）只读，不要删除任何文件。等你确认交接内容无误、了解项目与交接状态后，最早在第二轮对话再删除交接文件；判断不删除更合适就保留并说明原因。',
    ].join('\n')

    /** 新对话可编辑结尾段的默认值。 */
    const HANDOFF_NEW_BODY_DEFAULT = '读完后用两三句话概括你理解的当前状态和下一步，然后等我的指令。'

    function buildWritePrompt(filePath, origPreset, agentPreset, custom) {
      const values = {
        path: filePath || '',
        title: '',
        mode: agentPreset || 'standard',
        permission: origPreset || 'unknown',
        cwd: '',
        agents: '',
      }
      const text = typeof custom === 'string' ? custom.trim() : ''
      // 旧版整段自定义：不再拼固定头，整段替换后直接发送。
      if (text && isLegacyWholePrompt(text)) return applyHandoffVars(text, values)
      const body = text || HANDOFF_OLD_BODY_DEFAULT
      return fillFixedPrompt(HANDOFF_OLD_FIXED, values) + '\n\n' + applyHandoffVars(body, values)
    }

    function buildBootstrapPrompt(filePath, cwd, globalAgents, newTitle, agentPreset, custom) {
      const cleanCwd = typeof cwd === 'string' ? cwd.replace(/[\\/]+$/, '') : ''
      const values = {
        path: filePath || '',
        title: newTitle || '',
        mode: agentPreset || 'standard',
        permission: '',
        cwd: cleanCwd,
        agents: globalAgents || '~/.dsh/AGENTS.md',
      }
      const text = typeof custom === 'string' ? custom.trim() : ''
      // 旧版整段自定义：不再拼固定头，整段替换后直接发送。
      if (text && isLegacyWholePrompt(text)) return applyHandoffVars(text, values)
      const body = text || HANDOFF_NEW_BODY_DEFAULT
      const fixed = fillFixedPrompt(HANDOFF_NEW_FIXED, values, ['title', 'cwd'])
      return fixed + '\n\n' + applyHandoffVars(body, values)
    }

    /**
     * 执行一次交接请求（旧对话 → 新对话全自动）。
     *   kind === 'file'  只让模型写交接文件；
     *   kind === 'full'  写文件、恢复旧对话、建新对话、发读取清单、等首轮输出、收尾。
     * 计划与权限的改动由 host 在确认后完成（handoff-start），这里只负责恢复旧对话。
     */
    async function runHandoff(ctx, sessionId, req, onProgress) {
      const sessions = ctx.get('sessions')
      const ui = ctx.get('uiWorkspace')
      const step = typeof onProgress === 'function' ? onProgress : () => {}
      const { kind, origPreset, origPlanTier, agentPreset: requestedPreset } = handoffRequestInfo(req)
      const title = readTitle(ctx, sessionId)
      let cwd = ''
      let agentPreset = requestedPreset
      try {
        const row = sessions.list.getSnapshot().byId[sessionId]
        cwd = (row && row.cwd) || ''
        if (!agentPreset) {
          agentPreset = agentPresetOfSnapshot(sessions.list.getSnapshot().byId, sessionId)
        }
      } catch {
        cwd = ''
      }
      if (!agentPreset) agentPreset = await readAgentPreset(sessionId)

      const dir = (cwd ? cwd.replace(/[\\/]+$/, '') + '/' : '') + 'Handoff'
      const filePath = dir + '/handoff-' + formatStamp(new Date()) + '.md'
      const wanted = nextTitle(title)

      /** 把旧对话摆回交接前的状态：权限还原，计划档位写回交接前的值。返回是否全部成功。 */
      async function restoreOrigin() {
        let ok = true
        if (origPreset) ok = (await setPermissionPreset(sessionId, origPreset, 4000)) && ok
        ok = (await setPlanTierClient(sessionId, origPlanTier)) && ok
        return ok
      }

      try {
        step(1, HANDOFF_STEPS[0])
        await withBinding(ctx, sessionId, async (binding) => {
          await binding.session.prompt(
            [
              {
                type: 'text',
                text: buildWritePrompt(filePath, origPreset, agentPreset, tintConfig.promptCustomEnabled ? tintConfig.handoffOldPrompt : null),
              },
            ],
            'queue',
          )
        })

        if (kind !== 'full') return

        step(2, HANDOFF_STEPS[1])
        await waitIdle(ctx, sessionId, 300000)
        step(3, HANDOFF_STEPS[2])
        if (!(await restoreOrigin())) throw new Error('恢复旧对话的计划或权限失败')

        step(4, HANDOFF_STEPS[3])
        const before = new Set(sessions.list.getSnapshot().ids || [])
        let newId = ''
        try {
          ui.startSession(undefined, agentPreset ? { agentPreset } : {})
          newId = await waitNewSession(ctx, before, 15000)
        } catch {
          newId = ''
        }

        if (!newId) {
          // 退路：老方案，只把读取清单放进草稿，需要用户手动回车。
          try {
            ui.startSession(undefined, {
              prompt: buildBootstrapPrompt(
                filePath,
                cwd,
                globalPaths.globalAgents,
                wanted,
                agentPreset,
                tintConfig.promptCustomEnabled ? tintConfig.handoffNewPrompt : null,
              ),
              whenDraftExists: 'replace',
            })
          } catch {
            // 建会话失败时不再重试
          }
          throw new Error('未能自动创建新对话，已退回草稿方案，需要手动回车')
        }

        // 新对话要继承旧对话的工作模式：创建时已传 agentPreset，这里再复核并按需补设。
        if (agentPreset) {
          const actual = await readAgentPreset(newId)
          if (actual !== agentPreset) await setAgentPreset(newId, agentPreset, 8000)
        }

        // 弹窗跟着新对话走：把新会话 ID 也指向同一条交接记录。
        bindHandoffSession(sessionId, newId)

        // 新对话先摆成「计划关闭 + 仅只读」，再发读取清单。
        step(5, HANDOFF_STEPS[4])
        await setPlanTierClient(newId, 'off')
        await setPermissionPreset(newId, 'read-only', 6000)

        step(6, HANDOFF_STEPS[5])
        const bootstrap = buildBootstrapPrompt(
          filePath,
          cwd,
          globalPaths.globalAgents,
          wanted,
          agentPreset,
          tintConfig.promptCustomEnabled ? tintConfig.handoffNewPrompt : null,
        )
        await withBinding(ctx, newId, async (binding) => {
          await binding.session.prompt([{ type: 'text', text: bootstrap }], 'queue')
        })
        try {
          if (typeof ui.openSession === 'function') ui.openSession(newId)
        } catch {
          // 切不过去也不影响新对话继续跑
        }

        step(7, HANDOFF_STEPS[6])
        await waitFirstReply(ctx, newId, 900000)

        // 收尾：权限按交接词里写的来（读不到就沿用执行 handoff 时的权限），计划回轻量。
        step(8, HANDOFF_STEPS[7])
        const doc = await readHandoffDoc(filePath)
        const docPreset = normalizePreset(doc && doc.permission)
        if (doc && doc.permission && !docPreset) {
          reportHandoffFailure('permission-parse', String(doc.permission).slice(0, 80))
        }
        const finalPreset = docPreset || normalizePreset(origPreset) || 'workspace-write'
        const permOk = await setPermissionPreset(newId, finalPreset, 6000)
        const planOk = await setPlanTierClient(newId, 'light')
        if (!permOk || !planOk) {
          throw new Error('恢复新对话的权限或计划失败（权限 ' + finalPreset + '）')
        }

        step(9, HANDOFF_STEPS[8])
        try {
          await withBinding(ctx, newId, async (binding) => {
            await binding.session.rename(wanted)
          })
        } catch {
          // 改名失败不影响交接本身
        }
      } catch (err) {
        console.warn('[context-meter] handoff failed', err)
        try {
          await restoreOrigin()
        } catch {
          // 尽力恢复旧对话，失败不再叠加错误
        }
        try {
          await fetch('/context-meter/disabled', {
            method: 'POST',
            cache: 'no-store',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: sessionId, disabled: false }),
          })
        } catch {
          // 回滚停用标记失败时保持原样
        }
        throw err
      }
    }

    /** 交接弹窗按钮：确认后先让 host 改计划/权限，再跑客户端编排。 */
    async function confirmHandoff(sessionId) {
      const ui = getHandoffUi(sessionId)
      if (!ui || ui.phase !== 'confirm') return
      const req = ui.req || {}
      const kind = req.kind === 'file' ? 'file' : 'full'
      setHandoffUi(sessionId, {
        phase: 'running',
        index: 0,
        total: HANDOFF_STEPS.length,
        task: '准备中',
        error: '',
      })
      try {
        const started = await postHandoff(HANDOFF_START_ROUTE, { sessionId, kind })
        if (!started || !started.ok) {
          throw new Error((started && (started.error || started.reason)) || '启动交接失败')
        }
        await runHandoff(runtimeCtx, sessionId, req, (index, task) => {
          setHandoffUi(sessionId, { phase: 'running', index, total: HANDOFF_STEPS.length, task })
        })
        setHandoffUi(sessionId, {
          phase: 'success',
          index: HANDOFF_STEPS.length,
          closedAt: Date.now() + 3000,
          task: HANDOFF_STEPS[HANDOFF_STEPS.length - 1],
        })
      } catch (err) {
        console.warn('[context-meter] handoff failed', err)
        setHandoffUi(sessionId, {
          phase: 'failure',
          error: String((err && err.message) || err || '未知错误'),
        })
      }
    }

    /**
     * 取消：把权限与计划档位恢复到交接前，再收起弹窗。
     * 走的是 handoff-permission / handoff-plan 两条通用路由（旧宿主也认），
     * 这样即使宿主的 cancel 路由还是空操作，也不会把旧对话留在完全权限。
     */
    async function cancelHandoff(sessionId) {
      const { origPreset, origPlanTier } = handoffRequestInfo(getHandoffUi(sessionId)?.req)
      try {
        if (origPreset) await setPermissionPreset(sessionId, origPreset, 4000)
        await setPlanTierClient(sessionId, origPlanTier)
        await postHandoff(HANDOFF_CANCEL_ROUTE, { sessionId, planTier: origPlanTier, origPreset })
      } catch {
        // 恢复失败也照样收起
      }
      closeHandoff(sessionId)
    }

    /** 关闭弹窗；如有排队请求，立刻弹出下一个确认。 */
    function closeHandoff(sessionId) {
      const prev = getHandoffUi(sessionId)
      if (!prev) return
      clearHandoffUi(sessionId)
      if (!Array.isArray(prev.pending) || prev.pending.length === 0) return
      const next = prev.pending[0]
      setHandoffUi(prev.sessionId || sessionId, {
        phase: 'confirm',
        req: next,
        pending: prev.pending.slice(1),
        index: 0,
        total: HANDOFF_STEPS.length,
        task: '',
        error: '',
      })
    }

    function openHandoffLog() {
      fetch(HANDOFF_OPEN_LOG_ROUTE, { method: 'POST', cache: 'no-store' }).catch(() => {})
    }

    function HandoffDialog(props) {
      const sessionId = props.sessionId
      const [ui, setUi] = React.useState(getHandoffUi(sessionId))
      const [topY, setTopY] = React.useState(160)
      const [leftX, setLeftX] = React.useState(0)
      const [left, setLeft] = React.useState(3)
      const [logPath, setLogPath] = React.useState('')
      const cardRef = React.useRef(null)

      React.useEffect(() => {
        const listener = (sid, next) => {
          if (sid === sessionId) setUi(next)
        }
        handoffUiListeners.add(listener)
        setUi(getHandoffUi(sessionId))
        return () => {
          handoffUiListeners.delete(listener)
        }
      }, [sessionId])

      // 位置：贴着任务面板或输入框上沿；每 500ms 重测，窗口变化也重测。
      React.useEffect(() => {
        const measure = () => {
          const anchorTop = measureHandoffAnchor()
          const card = cardRef.current
          const cardHeight = card ? card.getBoundingClientRect().height : 0
          const nextTop =
            handoffDialogTop(anchorTop, cardHeight) ||
            Math.max(8, Math.round(window.innerHeight - 160 - cardHeight))
          setTopY(nextTop)
          setLeftX(measureComposerCenter())
          const composer =
            document.querySelector('[class*="composerBar"]') ||
            document.querySelector('[class*="composerSeat"]')
          if (!card || !composer) return
          applyHandoffReserve(
            handoffReserveHeight(card.getBoundingClientRect().top, composer.getBoundingClientRect().top),
          )
        }
        measure()
        const timer = window.setInterval(measure, 500)
        window.addEventListener('resize', measure)
        return () => {
          window.clearInterval(timer)
          window.removeEventListener('resize', measure)
          clearHandoffReserve()
        }
      }, [sessionId])

      const phase = ui ? ui.phase : ''

      // 弹窗收起后把对话让位清掉。
      React.useEffect(() => {
        if (!ui) clearHandoffReserve()
      }, [ui])

      // 失败卡片上显示 debug.log 的绝对路径。
      React.useEffect(() => {
        if (phase !== 'failure') return undefined
        let alive = true
        fetch(HANDOFF_LOG_ROUTE, { cache: 'no-store', headers: { accept: 'application/json' } })
          .then((res) => res.json())
          .then((body) => {
            if (alive && body && body.ok && body.path) setLogPath(String(body.path))
          })
          .catch(() => {})
        return () => {
          alive = false
        }
      }, [phase, sessionId])

      // 成功后 3 秒自动关闭；按记录里的 closedAt 算，两个视图共享同一份截止时间。
      React.useEffect(() => {
        if (phase !== 'success') return undefined
        const end = Number(ui && ui.closedAt) || Date.now() + 3000
        let closed = false
        const timer = window.setInterval(() => {
          const remain = Math.ceil((end - Date.now()) / 1000)
          if (remain <= 0) {
            window.clearInterval(timer)
            if (!closed) {
              closed = true
              closeHandoff(sessionId)
            }
            return
          }
          setLeft(remain)
        }, 250)
        return () => window.clearInterval(timer)
      }, [phase, sessionId, ui && ui.closedAt])

      // 确认态点卡片外任意位置 = 取消。
      React.useEffect(() => {
        if (phase !== 'confirm') return undefined
        const onDown = (event) => {
          if (cardRef.current && !cardRef.current.contains(event.target)) {
            cancelHandoff(sessionId)
          }
        }
        document.addEventListener('mousedown', onDown, true)
        return () => document.removeEventListener('mousedown', onDown, true)
      }, [phase, sessionId])

      if (!ui) return null

      const total = Number(ui.total) || HANDOFF_STEPS.length
      const index = Math.max(0, Math.min(total, Number(ui.index) || 0))
      const kindText = ui.req && ui.req.kind === 'file' ? '/handoff-file' : '/handoff'
      const lines = []
      const actions = []
      if (phase === 'confirm') {
        lines.push(
          h('div', { key: 'l1', className: '__cm-hd-head' },
            h(WarnIcon),
            h('span', { className: '__cm-hd-title' }, '您正在调用 ' + kindText + ' 命令')),
        )
        lines.push(
          h('div', { key: 'l2', className: '__cm-hd-line' },
            kindText === '/handoff-file' ? '此操作将会生成交接文件' : '此操作将会生成交接文件并自动开新对话'),
        )
        actions.push(
          h('button', { key: 'ok', type: 'button', className: '__cm-hd-btn __cm-hd-btn-ok', onClick: () => confirmHandoff(sessionId) }, '确认'),
          h('button', { key: 'cancel', type: 'button', className: '__cm-hd-btn __cm-hd-btn-cancel', onClick: () => cancelHandoff(sessionId) }, '取消'),
        )
      } else if (phase === 'running') {
        lines.push(
          h('div', { key: 'l1', className: '__cm-hd-head' },
            h(WarnIcon),
            h('span', { className: '__cm-hd-title' }, '命令 ' + kindText + ' 执行中…')),
        )
        lines.push(h('div', { key: 'l2', className: '__cm-hd-line' }, handoffStepText(index, total)))
        lines.push(h('div', { key: 'l3', className: '__cm-hd-line __cm-hd-muted __cm-hd-task' }, '当前任务：' + (ui.task || '准备中')))
      } else if (phase === 'success') {
        lines.push(
          h('div', { key: 'l1', className: '__cm-hd-head' },
            h(WarnIcon),
            h('span', { className: '__cm-hd-title' }, '命令 ' + kindText + ' 执行完毕')),
        )
        lines.push(h('div', { key: 'l2', className: '__cm-hd-line' }, handoffCountdown(left)))
        actions.push(
          h('button', { key: 'close', type: 'button', className: '__cm-hd-btn __cm-hd-btn-warn', onClick: () => closeHandoff(sessionId) }, '关闭'),
        )
      } else if (phase === 'failure') {
        lines.push(
          h('div', { key: 'l1', className: '__cm-hd-head' },
            h(WarnIcon),
            h('span', { className: '__cm-hd-title' }, '命令 ' + kindText + ' 执行失败')),
        )
        lines.push(h('div', { key: 'l2', className: '__cm-hd-line' }, '错误原因：' + (ui.error || '未知错误')))
        lines.push(
          h('div', { key: 'l3', className: '__cm-hd-line __cm-hd-muted' },
            '详细请检查 debug.log（' + (logPath || '加载中…') + '）'),
        )
        actions.push(
          h('button', { key: 'log', type: 'button', className: '__cm-hd-btn __cm-hd-btn-warn', onClick: openHandoffLog }, '打开日志目录'),
          h('button', { key: 'close', type: 'button', className: '__cm-hd-btn __cm-hd-btn-warn', onClick: () => closeHandoff(sessionId) }, '关闭'),
        )
      }

      const bar = phase === 'confirm'
        ? null
        : h(
            'div',
            { key: 'bar', className: '__cm-hd-progress' },
            h(
              'div',
              { className: '__cm-hd-progress-track' },
              phase === 'running'
                ? h('span', { className: '__cm-hd-progress-block' })
                : h('span', {
                    className:
                      '__cm-hd-fillbar ' +
                      (phase === 'success' ? '__cm-hd-progress-done' : '__cm-hd-progress-fail'),
                  }),
            ),
          )

      return ReactDOM.createPortal(
        h(
          'div',
          { className: '__cm-hd', role: 'dialog', ref: cardRef, style: { top: topY + 'px', left: leftX ? leftX + 'px' : undefined } },
          lines,
          bar,
          actions.length ? h('div', { className: '__cm-hd-actions' }, actions) : null,
        ),
        document.body,
      )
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
      const green = Number(tintConfig.green)
      const g = Number.isFinite(green) ? green : 40
      if (pct >= d) return tintConfig.dangerColor
      if (pct >= w) return tintConfig.warnColor
      if (pct >= g) return '#ffffff'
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
    /** 预览条上的斜纹叠加层，与主进度条 zoneStyle 的纹理一致。 */
    function stripeOverlay(color) {
      return 'repeating-linear-gradient(45deg,' + hexToRgba(color, 0.55) + ' 0 3px,transparent 3px 7px)'
    }

    function zoneStyle(left, right, color) {
      return {
        left: left + '%',
        width: Math.max(0, right - left) + '%',
        backgroundImage:
          'repeating-linear-gradient(45deg,' + hexToRgba(color, 0.55) + ' 0 3px,transparent 3px 7px)',
      }
    }

    // 绿色档（0–green）的未覆盖段显示绿色斜纹，和黄色/红色警示区一致。
    // 颜色与 bodyColor 的绿保持一致，不单独进 tint.json。
    const GREEN_COLOR = '#3fb950'

    const SOURCE_LABEL = {
      'cost-meter-ledger': 'cost-meter 账本',
      'billion-context': 'billion-context 实时统计',
    }

    const WARN_TEXT = 'dsh-usage-bar'
    const BACKFILL_LABEL = '统计历史Tokens'

    // 交接流程收尾失败时借警告条临时提示 5 秒，避免静默失败。
    let bannerNotice = ''
    let bannerNoticeTimer = 0
    const bannerNoticeListeners = new Set()
    function setBannerNotice(text) {
      bannerNotice = text || ''
      if (bannerNoticeTimer) clearTimeout(bannerNoticeTimer)
      bannerNoticeTimer = 0
      if (bannerNotice) {
        bannerNoticeTimer = setTimeout(() => {
          bannerNotice = ''
          bannerNoticeTimer = 0
          for (const fn of bannerNoticeListeners) {
            try { fn('') } catch { /* 单个订阅者出错不影响其它 */ }
          }
        }, 5000)
      }
      for (const fn of bannerNoticeListeners) {
        try { fn(bannerNotice) } catch { /* 单个订阅者出错不影响其它 */ }
      }
    }


    function progressText(ratio) {
      const pct = Math.max(0, Math.min(100, Math.round((Number(ratio) || 0) * 100)))
      return pct + '%'
    }

    // ---------------------------------------------------------------
    // 交接弹窗状态（模块级，按会话保存）
    //
    // 保存到这里而不是组件 state：用户切到别的会话再切回来，失败卡片仍然在；
    // 只有「关闭」按钮才会把失败态清掉。
    // ---------------------------------------------------------------
    // 一条交接记录 + 别名索引：旧会话和新会话都指向同一条记录，
    // 这样弹窗能在两边显示同一份进度，任意一边关闭也会同步消失。
    const handoffRecords = new Map()
    const handoffSessionIndex = new Map()
    const handoffUiListeners = new Set()

    /** 交接流程步骤：进度弹窗按这个顺序报「剩余步骤 / 当前任务」。 */
    const HANDOFF_STEPS = [
      '生成交接文件',
      '等待旧对话写完交接文件',
      '恢复旧对话的计划与权限',
      '创建新对话',
      '设置新对话的初始状态',
      '发送交接词',
      '等待新对话读完交接文件',
      '恢复新对话的权限与计划',
      '重命名新对话',
    ]

    /** 弹窗阶段。success/failure 是终态，卸载或超时后必须清掉，否则切回会话会重新渲染。 */
    const HANDOFF_PHASE = {
      confirm: 'confirm',
      running: 'running',
      success: 'success',
      failure: 'failure',
    }

    function isTerminalPhase(phase) {
      return phase === HANDOFF_PHASE.success || phase === HANDOFF_PHASE.failure
    }

    /** 从队列请求里取出这次交接的参数；缺省值与 host 入队时保持一致。 */
    function handoffRequestInfo(req) {
      return {
        kind: req && req.kind === 'file' ? 'file' : 'full',
        origPreset: String((req && req.origPreset) || ''),
        origPlanTier: String((req && req.origPlanTier) || 'light'),
        agentPreset: String((req && req.agentPreset) || ''),
      }
    }

    function handoffRecordId(sessionId) {
      return handoffSessionIndex.get(sessionId) || ''
    }

    function handoffAliases(recordId) {
      const out = []
      for (const [sid, rid] of handoffSessionIndex) {
        if (rid === recordId) out.push(sid)
      }
      return out
    }

    function getHandoffUi(sessionId) {
      const rid = handoffRecordId(sessionId)
      return rid ? handoffRecords.get(rid) || null : null
    }

    function notifyHandoffUi(sessionId, ui) {
      const rid = handoffRecordId(sessionId)
      const targets = rid ? handoffAliases(rid) : [sessionId]
      for (const target of targets) {
        for (const fn of handoffUiListeners) {
          try {
            fn(target, ui)
          } catch {
            // 单个订阅者出错不影响其它
          }
        }
      }
    }

    function setHandoffUi(sessionId, patch) {
      const rid = handoffRecordId(sessionId) || sessionId
      const prev = handoffRecords.get(rid) || {}
      const next = {
        ...prev,
        ...patch,
        id: rid,
        sessionId: prev.sessionId || sessionId,
        updatedAt: Date.now(),
      }
      handoffRecords.set(rid, next)
      handoffSessionIndex.set(sessionId, rid)
      if (!handoffSessionIndex.has(rid)) handoffSessionIndex.set(rid, rid)
      notifyHandoffUi(sessionId, next)
      return next
    }

    /** 把新会话也挂到同一条交接记录上（新旧对话共享弹窗）。 */
    function bindHandoffSession(fromSessionId, toSessionId) {
      if (!fromSessionId || !toSessionId) return
      const rid = handoffRecordId(fromSessionId)
      if (!rid) return
      handoffSessionIndex.set(toSessionId, rid)
      const record = handoffRecords.get(rid)
      if (record) notifyHandoffUi(toSessionId, record)
    }

    function clearHandoffUi(sessionId) {
      const rid = handoffRecordId(sessionId)
      if (!rid) return
      const targets = handoffAliases(rid)
      handoffRecords.delete(rid)
      for (const [sid, value] of Array.from(handoffSessionIndex)) {
        if (value === rid) handoffSessionIndex.delete(sid)
      }
      for (const target of targets) {
        for (const fn of handoffUiListeners) {
          try {
            fn(target, null)
          } catch {
            // 忽略单个订阅者错误
          }
        }
      }
    }

    function handoffStepText(index, total) {
      const t = Number(total) || HANDOFF_STEPS.length
      const i = Math.max(0, Math.min(t, Number(index) || 0))
      return '已完成：' + i + '/' + t
    }

    function handoffCountdown(n) {
      return '此窗口将在（倒数 ' + Math.max(0, Math.round(Number(n) || 0)) + 's）后关闭'
    }

    /**
     * 弹窗要贴住的上沿 Y：任务面板或输入框的顶部（取更靠上的一个），量不到返回 0。
     */
    function measureHandoffAnchor() {
      let top = 0
      try {
        const composer =
          document.querySelector('[class*="composerBar"]') ||
          document.querySelector('[class*="composerSeat"]')
        if (composer) top = composer.getBoundingClientRect().top
        const todo =
          document.querySelector('[class*="todoDock"]') ||
          document.querySelector('[class*="TodoPanel"]')
        if (todo) {
          const rect = todo.getBoundingClientRect()
          if (rect.height > 0 && rect.top > 40 && (!top || rect.top < top)) top = rect.top
        }
      } catch {
        top = 0
      }
      return top > 0 ? Math.round(top) : 0
    }

    /**
     * 对话输入框的水平中心（视口坐标）。弹窗和横幅都对齐到这里，
     * 侧栏开合导致对话栏变宽/变窄时也跟着移动；量不到返回 0。
     */
    function measureComposerCenter() {
      try {
        const composer =
          document.querySelector('[class*="composerBar"]') ||
          document.querySelector('[class*="composerSeat"]')
        if (!composer) return 0
        const rect = composer.getBoundingClientRect()
        if (!rect.width) return 0
        return Math.round(rect.left + rect.width / 2)
      } catch {
        return 0
      }
    }

    /** 弹窗顶边：底边贴在上沿上方 6px。量不到锚点时返回 0，由调用方兜底。 */
    function handoffDialogTop(anchorTop, cardHeight) {
      const a = Number(anchorTop)
      const h = Number(cardHeight) || 0
      if (!Number.isFinite(a) || a <= 0) return 0
      return Math.max(8, Math.round(a - h - 6))
    }

    let handoffReserveEl = null

    /** 让位高度：弹窗顶边到输入区顶边的距离，再加 4px 余量。 */
    function handoffReserveHeight(dialogTop, composerTop) {
      const d = Number(dialogTop)
      const c = Number(composerTop)
      if (!Number.isFinite(d) || !Number.isFinite(c)) return 0
      return Math.max(0, Math.round(c - d) + 4)
    }

    /**
     * 在对话滚动体的 composerSeat 之前插一个零交互占位块：
     * 消息滚到底时，最后一行会停在占位块上方，也就是弹窗顶边附近。
     */
    function ensureHandoffReserve() {
      const scroller = document.querySelector('[data-conversation-scroll]')
      if (!scroller) return null
      const seat = scroller.querySelector('[class*="composerSeat"]')
      if (!seat || !seat.parentElement) return null
      if (handoffReserveEl && handoffReserveEl.isConnected) return handoffReserveEl
      const el = document.createElement('div')
      el.id = '__cm-hd-reserve'
      el.style.cssText = 'flex:none;height:0;pointer-events:none'
      seat.parentElement.insertBefore(el, seat)
      handoffReserveEl = el
      return el
    }

    function applyHandoffReserve(height) {
      const el = ensureHandoffReserve()
      if (!el) return 0
      const h = Math.max(0, Math.round(Number(height) || 0))
      const scroller = document.querySelector('[data-conversation-scroll]')
      const atBottom = scroller
        ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40
        : false
      const prev = parseFloat(el.style.height) || 0
      el.style.height = h + 'px'
      if (scroller && h !== prev && atBottom) {
        window.requestAnimationFrame(() => {
          scroller.scrollTop = scroller.scrollHeight
        })
      }
      return h
    }

    function clearHandoffReserve() {
      if (handoffReserveEl && handoffReserveEl.isConnected) {
        handoffReserveEl.style.height = '0px'
      }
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
      const [bannerX, setBannerX] = React.useState(0)
      // 横幅横向对齐输入框中心；侧栏开合时每 500ms 跟随一次。
      React.useEffect(() => {
        const measure = () => setBannerX(measureComposerCenter())
        measure()
        const timer = window.setInterval(measure, 500)
        window.addEventListener('resize', measure)
        return () => {
          window.clearInterval(timer)
          window.removeEventListener('resize', measure)
        }
      }, [])
      const [backfill, setBackfill] = React.useState(null)
      const backfillTimer = React.useRef(0)
      const hideTimer = React.useRef(0)
      const [bannerTopPx, setBannerTopPx] = React.useState(48)
      const [notice, setNotice] = React.useState(bannerNotice)
      React.useEffect(() => {
        bannerNoticeListeners.add(setNotice)
        return () => { bannerNoticeListeners.delete(setNotice) }
      }, [])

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
        if (backfillTimer.current) {
          window.clearInterval(backfillTimer.current)
          backfillTimer.current = 0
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

        const schedule = () => {
          window.clearTimeout(timer)
          timer = window.setTimeout(async () => {
            await load()
            if (alive) schedule()
          }, tintConfig.pollMs > 0 ? tintConfig.pollMs : POLL_MS)
        }
        load()
        schedule()
        return () => {
          alive = false
          window.clearTimeout(timer)
        }
      }, [sessionId, refresh])

      // 交接请求轮询：host 只负责登记，这里收到后先弹确认，不直接执行。
      React.useEffect(() => {
        if (!sessionId || !runtimeCtx) return undefined
        let alive = true

        async function tick() {
          if (!alive) return
          try {
            const res = await fetch(
              HANDOFF_ROUTE + '?sessionId=' + encodeURIComponent(sessionId),
              { cache: 'no-store', headers: { accept: 'application/json' } },
            )
            const body = await res.json()
            if (!alive || !body || !body.ok) return
            const list = Array.isArray(body.requests) ? body.requests : []
            if (list.length === 0) return
            const current = getHandoffUi(sessionId)
            if (!current) {
              setHandoffUi(sessionId, {
                phase: 'confirm',
                req: list[0],
                pending: list.slice(1),
                index: 0,
                total: HANDOFF_STEPS.length,
                task: '',
                error: '',
                countdown: 3,
              })
            } else {
              const pending = Array.isArray(current.pending) ? current.pending.slice() : []
              for (const req of list) pending.push(req)
              setHandoffUi(sessionId, { pending })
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

      function cancelBackfill() {
        if (backfillTimer.current) {
          window.clearInterval(backfillTimer.current)
          backfillTimer.current = 0
        }
        if (hideTimer.current) {
          window.clearTimeout(hideTimer.current)
          hideTimer.current = 0
        }
        setBackfill(null)
      }

      function finishBackfill(jobId) {
        if (backfillTimer.current) {
          window.clearInterval(backfillTimer.current)
          backfillTimer.current = 0
        }
        if (hideTimer.current) {
          window.clearTimeout(hideTimer.current)
          hideTimer.current = 0
        }
        setBackfill({ status: 'done', progress: 1, jobId })
        setRefresh((n) => n + 1)
        // 「完成」停留 1 秒后收起悬浮条。
        hideTimer.current = window.setTimeout(() => {
          hideTimer.current = 0
          setBackfill(null)
        }, 1000)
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
              setBackfill({ status: 'error', progress: 0, error: body.error || '回填失败' })
            } else {
              setBackfill({
                status: body.status || 'running',
                progress: Number(body.progress) || 0,
                jobId,
              })
            }
          } catch (err) {
            window.clearInterval(backfillTimer.current)
            backfillTimer.current = 0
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
            setBackfill({ status: 'error', progress: 0, error: errorText(err) })
          })
      }

      const data = state.data
      // 只有自采缺历史、并且 cost-meter / billion-context 都没有这个会话数据时才提示。
      const migration = state.meta && state.meta.migration
      const showWarn =
        state.status === 'ok' &&
        Boolean(sessionId) &&
        Boolean(migration && migration.needed)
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
            tintConfig.showBar
              ? h('span', {
                  className: '__cm-track',
                  style: { width: (tintConfig.barLength || 180) + 'px' },
                })
              : null,
            tintConfig.showTokens === 'both' || tintConfig.showTokens === 'tokens'
              ? h(
                  'span',
                  { className: '__cm-num' },
                  '-- / ' + format(tintConfig.window > 0 ? tintConfig.window : DEFAULT_WINDOW),
                )
              : null,
          ),
        )
      }

      const limit = tintConfig.window > 0 ? tintConfig.window : DEFAULT_WINDOW
      const warnPct = clampPct(tintConfig.warn, 60)
      const dangerPct = clampPct(tintConfig.danger, 80)
      const greenPct = clampPct(tintConfig.green, 40)
      const warnTokens = (limit * warnPct) / 100
      const dangerTokens = (limit * dangerPct) / 100
      const input = Number(data.inputTokens) || 0
      const pctRaw = limit > 0 ? (input / limit) * 100 : 0
      const pct = Math.max(0, Math.min(100, pctRaw))
      const color = tintConfig.colorHint ? bodyColor(pct) : 'inherit'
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
        '数据源：' + (sources || '未知') + '（每 ' + (tintConfig.pollMs || POLL_MS) / 1000 + ' 秒刷新）',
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
          tintConfig.showBar
            ? h(
            'span',
            { className: '__cm-track', style: { width: (tintConfig.barLength || 180) + 'px' } },
            h(
              'span',
              {
                className: '__cm-zone __cm-zone-green',
                style: zoneStyle(0, greenPct, GREEN_COLOR),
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
          )
            : null,
          tintConfig.showTokens === 'both' || tintConfig.showTokens === 'tokens'
            ? h('span', { className: '__cm-num', style: { color } }, format(input) + ' / ' + format(limit))
            : null,
          tintConfig.showTokens === 'both'
            ? h('span', { className: '__cm-sep', style: { color } }, '·')
            : null,
          tintConfig.showTokens === 'both' || tintConfig.showTokens === 'percent'
            ? h('span', { className: '__cm-num', style: { color } }, pctRaw.toFixed(1) + '%')
            : null,
        ),
        h(HandoffDialog, { sessionId }),
        showWarn || Boolean(notice)
          ? ReactDOM.createPortal(
              h(
                'div',
                {
                  className: '__cm-banner',
                  role: 'status',
                  style: { top: bannerTopPx + 'px', left: bannerX ? bannerX + 'px' : '50%' },
                  title: '当前统计只包含插件启用后新增的 tokens；点击「统计历史Tokens」会扫描该对话历史，把此前的 tokens 补进累计。',
                },
                h(WarnIcon, null),
                h('span', { className: '__cm-banner-text' }, notice || (WARN_TEXT + '：当前统计只包含插件启用后新增的 tokens')),
                showProgress
                  ? h(
                      'span',
                      {
                        className: '__cm-progress',
                        title: backfillDone ? '回填完成' : '正在扫描该对话的历史日志',
                      },
                      h('span', { className: '__cm-banner-text' }, backfillDone ? '完成' : '统计中'),
                      h(
                        'span',
                        { className: '__cm-progress-track' },
                        h('span', {
                          className: '__cm-progress-fill',
                          style: { width: Math.round((Number(backfill.progress) || 0) * 100) + '%' },
                        }),
                      ),
                      h(
                        'span',
                        { className: '__cm-progress-pct' },
                        progressText(Number(backfill.progress) || 0),
                      ),
                    )
                  : null,
                showProgress
                  ? backfillRunning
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
    const UPDATE_ROUTE = '/context-meter/update'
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
      green: 40,
      window: DEFAULT_WINDOW,
      barLength: 180,
      warnColor: '#e6a700',
      dangerColor: '#e5534b',
      showBar: true,
      showTokens: 'both',
      pollMs: POLL_MS,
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

      // 先还原本行所有曾上色的元素，保证是「从干净状态重画」。
      clearUnder(target)

      // 停用状态：整行压暗 + 删除线。用行根元素上的 data-cm-off 属性驱动 CSS，
      // 不写标题节点的内联样式——会话输出中 React 会高频重建标题节点，
      // 内联样式会被覆盖，表现为「输出中点按钮没反应、结束后才恢复」。
      // data-* 属性不在 React 的 diff 范围内，重渲染不会把它删掉。
      if (disabled) {
        target.setAttribute('data-cm-off', '1')
        return { pct, hits: 0, disabled: true, color: 'inherit' }
      }
      target.removeAttribute('data-cm-off')

      if (!tintConfig.colorHint) {
        return { pct, hits: 0, cleared: true }
      }

      if (!tintConfig.tintSidebar) {
        return { pct, hits: 0, cleared: true }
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

      if (!tintConfig.showDisable) return null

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
          'data-cm-sid': sid,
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
      buildWritePrompt,
      HANDOFF_OLD_FIXED,
      HANDOFF_OLD_BODY_DEFAULT,
      HANDOFF_NEW_FIXED,
      HANDOFF_NEW_BODY_DEFAULT,
      HANDOFF_VARS,
      applyHandoffVars,
      isLegacyWholePrompt,
      agentPresetOfSnapshot,
      normalizePreset,
      handoffStepText,
      handoffCountdown,
      handoffReserveHeight,
      handoffDialogTop,
      greenZone: () => zoneStyle(0, Number(tintConfig.green) || 40, GREEN_COLOR),
      warnText: () => WARN_TEXT,
      backfillLabel: () => BACKFILL_LABEL,
      progressText,
      bannerTop,
    }
    RowTint.derive = { sidOf, normId, paintRow }
    DisableToggle.derive = { sidOf, toggleDisabled, disabledSet }

    // ---------- 插件详情页：版本号 + 档位徽章 ----------
    /** 只在自己的详情页显示；subject 取法与同工作区的 dsh-plugin-guard 一致。 */
    const SELF_NAME = 'dsh-usage-bar'

    function subjectName(subject) {
      if (!subject) return ''
      if (typeof subject === 'string') return subject
      // 插件详情页的 subject 是 { kind: 'bundle' | 'row', pkg: { name } }；
      // item 详情页是 { kind: 'item', id }。先看 pkg.name，再退回旧的取法。
      const pkg = subject.pkg || subject.subject?.pkg
      return (
        (pkg && pkg.name) ||
        subject.moduleName ||
        subject.packageName ||
        subject.id ||
        subject.subject?.moduleName ||
        subject.subject?.name ||
        ''
      )
    }

    function isSelfSubject(subject) {
      const name = subjectName(subject)
      return name === SELF_NAME || name.endsWith('/' + SELF_NAME)
    }

    /** 详情页标题右侧的「有可用更新」：挂载时查一次 npm 最新版，有更新才出现。 */
    function UpdateBadge(props) {
      const [state, setState] = React.useState({ ready: false, available: false, latest: '', busy: false, error: '' })
      const subject = props && (props.subject || props)
      const key = subjectName(subject)

      React.useEffect(() => {
        if (!key || !isSelfSubject(subject)) return undefined
        let alive = true
        fetch(UPDATE_ROUTE, { cache: 'no-store', headers: { accept: 'application/json' } })
          .then((res) => (res.ok ? res.json() : null))
          .then((body) => {
            if (!alive || !body || !body.ok) return
            setState((prev) => ({ ...prev, ready: true, available: Boolean(body.available), latest: body.latest || '' }))
          })
          .catch(() => {})
        return () => {
          alive = false
        }
      }, [key])

      if (!key || !isSelfSubject(subject) || !state.ready || !state.available) return null
      const run = () => {
        setState((prev) => ({ ...prev, busy: true, error: '' }))
        fetch(UPDATE_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ version: state.latest }),
        })
          .then(async (res) => {
            const body = await res.json().catch(() => null)
            if (!res.ok || !body || body.ok === false) throw new Error((body && body.error) || '更新失败')
            setState((prev) => ({ ...prev, busy: false, ready: false, available: false }))
          })
          .catch((err) => {
            setState((prev) => ({ ...prev, busy: false, error: String((err && err.message) || err) }))
          })
      }
      return h(
        'div',
        { className: '__cm-update' },
        h(Button, { variant: 'primary', disabled: state.busy, onClick: run }, state.busy ? '更新中…' : '有可用更新'),
        state.error ? h('span', { className: '__cm-update-err' }, state.error) : null,
      )
    }

    /** 详情页配置卡：从 host 响应里取 8 项预设值，非法字段回退默认。 */
    function pickTintSettings(body) {
      const pick = (v, fallback) => (typeof v === 'boolean' ? v : fallback)
      const poll = POLL_MS_VALUES.indexOf(Number(body && body.pollMs)) >= 0 ? Number(body.pollMs) : 4000
      return {
        showBar: pick(body && body.showBar, true),
        showTokens: (body && body.showTokens) === 'tokens' || (body && body.showTokens) === 'percent'
          ? body.showTokens
          : 'both',
        pollMs: poll,
        tintSidebar: pick(body && body.tintSidebar, true),
        showDisable: pick(body && body.showDisable, true),
        window: Number(body && body.window) > 0 ? Number(body.window) : DEFAULT_WINDOW,
        warn: clampPct(body && body.warn, 60),
        green: clampPct(body && body.green, 40),
        danger: clampPct(body && body.danger, 80),
        barLength: Number(body && body.barLength) > 0 ? Number(body.barLength) : 180,
        colorHint: pick(body && body.colorHint, true),
        handoffEnabled: pick(body && body.handoffEnabled, true),
        promptCustomEnabled: pick(body && body.promptCustomEnabled, false),
        handoffOldAction:
          body && (body.handoffOldAction === 'none' || body.handoffOldAction === 'archive' || body.handoffOldAction === 'mark')
            ? body.handoffOldAction
            : 'mark',
        handoffOldPrompt: typeof (body && body.handoffOldPrompt) === 'string' ? body.handoffOldPrompt : '',
        handoffNewPrompt: typeof (body && body.handoffNewPrompt) === 'string' ? body.handoffNewPrompt : '',
        sourceContext: pick(body && body.sourceContext, true),
        sourceCostMeter: pick(body && body.sourceCostMeter, true),
      }
    }

    /** 把数字限制在 [min, max]，非法值回落到 min。 */
    function clampRange(value, min, max) {
      const n = Number(value)
      if (!Number.isFinite(n)) return min
      return Math.min(max, Math.max(min, n))
    }

    /**
     * 滑块 + 数字框联动。拖动滑块立即更新；数字框在失焦或回车时提交，
     * 避免输入中途被 clamp 打断（例如从 50 改到 500，敲到 5 时不会跳回）。
     */
    function RangeSlider(props) {
      const disabled = Boolean(props.disabled)
      const min = props.min
      const max = props.max
      const value = clampRange(props.value, min, max)
      const [draft, setDraft] = React.useState(String(value))
      React.useEffect(() => {
        setDraft(String(value))
      }, [value])
      const commit = () => {
        props.onChange(clampRange(Number(draft), min, max))
      }
      return h(
        'div',
        { className: '__cm-range' + (disabled ? ' is-disabled' : '') },
        h('input', {
          type: 'range',
          min,
          max,
          step: props.step,
          value,
          disabled,
          'aria-label': props.label || '',
          style: { '--cm-fill': ((value - min) / (max - min) * 100) + '%' },
          onChange: (event) => props.onChange(Number(event.target.value)),
        }),
        h('input', {
          type: 'number',
          min,
          max,
          step: 1,
          value: draft,
          disabled,
          onChange: (event) => setDraft(event.target.value),
          onBlur: commit,
          onKeyDown: (event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
          },
        }),
        h('span', { className: '__cm-range-unit' }, props.unit || ''),
      )
    }

    /** 相邻两个阈值至少相差的百分点，与 host 校验保持一致。 */
    const PREVIEW_GAP = 5

    /**
     * 阈值预览：按配置的进度条长度画四色条，三个三角滑块可拖拽；
     * 每个滑块带 M token 与百分比输入框，两边同步。
     * 橙色预警的滑块放在条上方，其余两个在下方，避免拥挤。
     */
    function ThresholdPreview(props) {
      const { form, update } = props
      const barRef = React.useRef(null)
      const [drag, setDrag] = React.useState(null)
      const [drafts, setDrafts] = React.useState({})
      React.useEffect(() => { setDrafts({}) }, [form.green, form.warn, form.danger])
      const total = Number(form.window) > 0 ? Number(form.window) : DEFAULT_WINDOW
      const pctOf = (key) => clampRange(form[key], 0, 100)
      const green = pctOf('green')
      const warn = pctOf('warn')
      const danger = pctOf('danger')
      const limits = {
        green: [10, Math.max(10, warn - PREVIEW_GAP)],
        warn: [green + PREVIEW_GAP, Math.max(green + PREVIEW_GAP, danger - PREVIEW_GAP)],
        danger: [warn + PREVIEW_GAP, 100],
      }

      React.useEffect(() => {
        if (!drag) return
        const move = (event) => {
          const el = barRef.current
          if (!el) return
          const rect = el.getBoundingClientRect()
          if (!rect.width) return
          const percent = ((event.clientX - rect.left) / rect.width) * 100
          const [min, max] = limits[drag]
          update(drag, Math.round(clampRange(percent, min, max)))
        }
        const stop = () => setDrag(null)
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', stop)
        window.addEventListener('pointercancel', stop)
        return () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', stop)
          window.removeEventListener('pointercancel', stop)
        }
      }, [drag])

      const tokenValue = (key) => Math.round((pctOf(key) / 100) * total)
      const thumb = (key, label) => {
        const [min, max] = limits[key]
        return h(
          'div',
          {
            className: '__cm-thumb' + (key === 'warn' ? ' is-up' : ''),
            style: { left: pctOf(key) + '%' },
          },
          h(
            'div',
            { className: '__cm-thumb-box' },
            h('input', {
              type: 'number',
              className: '__cm-thumb-input',
              min: 0,
              max: Math.round(total / 1000000),
              step: 1,
              value: drafts[key + ':tok'] !== undefined ? drafts[key + ':tok'] : Math.round((tokenValue(key) / 1000000) * 10) / 10,
              'aria-label': label + ' token 数',
              onChange: (event) => setDrafts((prev) => ({ ...prev, [key + ':tok']: event.target.value })),
              onBlur: () => {
                const raw = drafts[key + ':tok']
                if (raw === undefined) return
                const v = Number(raw)
                if (Number.isFinite(v)) update(key, Math.round(clampRange(((v * 1000000) / total) * 100, min, max)))
                setDrafts((prev) => { const next = { ...prev }; delete next[key + ':tok']; return next })
              },
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
              },
            }),
            h('span', { className: '__cm-thumb-unit' }, 'M'),
          ),
          h(
            'div',
            { className: '__cm-thumb-box' },
            h('input', {
              type: 'number',
              className: '__cm-thumb-input',
              min: 0,
              max: 100,
              step: 1,
              value: drafts[key + ':pct'] !== undefined ? drafts[key + ':pct'] : Math.round(pctOf(key)),
              'aria-label': label + ' 百分比',
              onChange: (event) => setDrafts((prev) => ({ ...prev, [key + ':pct']: event.target.value })),
              onBlur: () => {
                const raw = drafts[key + ':pct']
                if (raw === undefined) return
                const v = Number(raw)
                if (Number.isFinite(v)) update(key, Math.round(clampRange(v, min, max)))
                setDrafts((prev) => { const next = { ...prev }; delete next[key + ':pct']; return next })
              },
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
              },
            }),
            h('span', { className: '__cm-thumb-unit' }, '%'),
          ),
          h('div', { className: '__cm-thumb-label' }, label),
          h('div', {
            className: '__cm-thumb-tri',
            title: label + '：拖拽调整',
            onPointerDown: (event) => {
              event.preventDefault()
              setDrag(key)
            },
          }),
        )
      }

      return h(
        'div',
        { className: '__cm-preview', ref: barRef, style: { width: (form.barLength || 180) + 'px' } },
        h(
          'div',
          { className: '__cm-preview-track' },
          h('span', { className: '__cm-preview-seg', style: { width: green + '%', background: GREEN_COLOR, backgroundImage: stripeOverlay(GREEN_COLOR) } }),
          h('span', { className: '__cm-preview-seg', style: { width: warn - green + '%', background: 'rgba(128,128,128,.30)' } }),
          h('span', { className: '__cm-preview-seg', style: { width: danger - warn + '%', background: form.warnColor || '#e6a700', backgroundImage: stripeOverlay(form.warnColor || '#e6a700') } }),
          h('span', { className: '__cm-preview-seg', style: { width: 100 - danger + '%', background: form.dangerColor || '#e5534b', backgroundImage: stripeOverlay(form.dangerColor || '#e5534b') } }),
        ),
        thumb('green', '绿色起点'),
        thumb('warn', '预警点'),
        thumb('danger', '危险点'),
      )
    }

    /**
     * 设置 → 插件 → dsh-usage-bar 详情页下方的「配置」卡。
     * 10 项设置直接写 host 的 tint.json，保存后约 5 秒内生效；不新增设置按钮。
     */
    /** plugins.detail.section 入口：只在本插件的 bundle 页/row 页渲染配置卡。 */
    function SettingsSection(props) {
      try {
        const subject = props && (props.subject || props)
        if (!subject || (subject.kind !== 'bundle' && subject.kind !== 'row')) return null
        if (isSelfSubject(subject)) return h(TintSettings)
        // 诊断行：仅当本插件详情页的 subject 没被识别时出现，用来暴露 subject 的实际形态。
        return h(
          'div',
          { className: '__cm-settings-diagnostic' },
          'dsh-usage-bar 配置区已挂载，subject=' + (subjectName(subject) || '(empty)'),
        )
      } catch (err) {
        return h('div', { className: '__cm-settings' }, '配置加载失败：' + String(err))
      }
    }

    function TintSettings() {
      const [form, setForm] = React.useState(null)
      const [initial, setInitial] = React.useState('')
      const [saving, setSaving] = React.useState(false)
      const [available, setAvailable] = React.useState({ context: true, costMeter: true })

      const [error, setError] = React.useState('')
      const [flash, setFlash] = React.useState(false)

      React.useEffect(() => {
        let alive = true
        fetch(TINT_ROUTE, { cache: 'no-store', headers: { accept: 'application/json' } })
          .then((res) => (res.ok ? res.json() : null))
          .then((body) => {
            if (!alive || !body || !body.ok) return
            const next = pickTintSettings(body)
            setForm(next)
            setInitial(JSON.stringify(next))
            setAvailable(body.available || { context: true, costMeter: true })
          })
          .catch(() => {
            if (alive) setError('读取配置失败')
          })
        return () => {
          alive = false
        }
      }, [])

      const update = (key, value) => {

        setForm((prev) => ({ ...prev, [key]: value }))
      }

      const userPicked = React.useRef(false)
      const prevShowDisable = React.useRef(null)
      React.useEffect(() => {
        if (!form) return
        const prev = prevShowDisable.current
        prevShowDisable.current = form.showDisable
        if (!form.showDisable && form.handoffOldAction === 'mark') {
          setForm((p) => ({ ...p, handoffOldAction: 'none' }))
        } else if (
          form.showDisable &&
          prev === false &&
          !userPicked.current &&
          form.handoffOldAction === 'none'
        ) {
          setForm((p) => ({ ...p, handoffOldAction: 'mark' }))
        }
      }, [form && form.showDisable])

      // 所有 hooks 必须在本组件每次渲染时按同样顺序执行：等 useRef/useEffect 都声明完，
      // 再决定「读取中」的占位渲染，否则 form 从 null 变成对象时会多出 hooks，React 会抛
      // 「Rendered more hooks than during the previous render」并让整个配置卡消失。
      if (!form) {
        return h(
          'div',
          { className: '__cm-settings' },
          h(
            'div',
            { className: '__cm-settings-head' },
            h('div', { className: '__cm-settings-title' }, '配置'),
            h('div', { className: '__cm-settings-sub' }, '正在读取配置…'),
          ),
          h('div', { className: '__cm-skeleton' }),
          h('div', { className: '__cm-skeleton' }),
          h('div', { className: '__cm-skeleton' }),
        )
      }

      const dirty = JSON.stringify(form) !== initial

      const row = (label, hint, control) =>
        h(
          'div',
          { className: '__cm-setting' },
          h(
            'div',
            { className: '__cm-setting-label' },
            h('span', null, label),
            hint ? h('span', { className: '__cm-setting-hint' }, hint) : null,
          ),
          h('div', { className: '__cm-setting-ctl' }, control),
        )

      const toggle = (key, label) =>
        h(Switch, {
          checked: Boolean(form[key]),
          label,
          onChange: (next) => update(key, next),
        })

      const number = (key, min, max, step) =>
        h('input', {
          type: 'number',
          min,
          max,
          step,
          value: form[key],
          onChange: (event) => update(key, Number(event.target.value)),
        })

      const actionButton = (value, label, disabled, extra) =>
        h(
          'button',
          {
            type: 'button',
            className:
              '__cm-action-btn' +
              (form.handoffOldAction === value ? ' is-on' : '') +
              (extra ? ' ' + extra : ''),
            disabled,
            onClick: () => {
              userPicked.current = true
              update('handoffOldAction', value)
            },
          },
          label,
        )

      const colorInput = (key) =>
        h(
          'div',
          { className: '__cm-color' },
          h('input', {
            type: 'color',
            value: form[key] || '#e6a700',
            'aria-label': key,
            onChange: (event) => update(key, event.target.value),
          }),
          h('span', { className: '__cm-color-hex' }, form[key] || ''),
        )

      const normalizePrompts = (payload) => {
        const clean = { ...payload }
        if (clean.handoffOldPrompt === HANDOFF_OLD_BODY_DEFAULT) clean.handoffOldPrompt = ''
        if (clean.handoffNewPrompt === HANDOFF_NEW_BODY_DEFAULT) clean.handoffNewPrompt = ''
        return clean
      }

      // 提示词输入框左侧的变量清单（纯展示，不可点）。
      const promptVars = (names) =>
        h(
          'div',
          { className: '__cm-prompt-vars' },
          h('span', { className: '__cm-setting-hint' }, '可用变量'),
          ...names.map((name) =>
            h(
              'span',
              { key: name, className: '__cm-prompt-var', title: (HANDOFF_VARS[name] || {}).desc || '' },
              '[/' + name + ']',
            ),
          ),
        )

      // 旧版整段自定义仍按整段生效，这里给出提示与一键恢复分段编辑。
      const promptsLocked = !form.handoffEnabled || !form.promptCustomEnabled
      const legacyPromptNote = (key) =>
        isLegacyWholePrompt(form[key])
          ? h(
              'div',
              { className: '__cm-prompt-legacy' },
              h('span', null, '检测到旧版整段自定义：仍按整段生效，固定头不会重复拼接。'),
              h(
                'button',
                {
                  type: 'button',
                  className: '__cm-action-btn',
                  disabled: promptsLocked,
                  onClick: () => update(key, ''),
                },
                '恢复分段编辑',
              ),
            )
          : null

      const sourceToggle = (key, ok) =>
        h(
          'div',
          { className: '__cm-source' },
          h(Switch, {
            checked: ok && Boolean(form[key]),
            label: key,
            disabled: !ok,
            onChange: (next) => {
              if (ok) update(key, next)
            },
          }),
          ok ? null : h('span', { className: '__cm-source-warn' }, '未检测到此插件'),
        )

      const reset = () => save(pickTintSettings({}))

      const save = async (payload) => {
        setSaving(true)
        setError('')
        try {
          const res = await fetch(TINT_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(normalizePrompts(payload || form)),
          })
          const body = await res.json().catch(() => null)
          if (!res.ok || !body || body.ok === false) {
            setError((body && body.error) || '保存失败（HTTP ' + res.status + '）')
            return
          }
          const next = pickTintSettings(body)
          setForm(next)
          setInitial(JSON.stringify(next))
          setFlash(true)
          setTimeout(() => setFlash(false), 1600)
        } catch (err) {
          setError('保存失败：' + (err && err.message ? err.message : String(err)))
        } finally {
          setSaving(false)
        }
      }

      return h(
        'div',
        { className: '__cm-settings' },
        h(
          'div',
          { className: '__cm-settings-head' },
          h('div', { className: '__cm-settings-title' }, '配置'),
          h(
            'div',
            { className: '__cm-settings-sub' },
            '显示、刷新频率、告警阈值、交接与数据源。',
          ),
        ),
        h('div', { className: '__cm-settings-group' }, '界面'),
        row('顶部进度条', '关闭后会话头部不再显示进度条', toggle('showBar', '顶部进度条')),
        row(
          '显示方式',
          '',
          h(SegmentedControl, {
            id: 'cm-show-tokens',
            value: form.showTokens,
            options: [
              { value: 'both', label: 'Token 与百分比' },
              { value: 'tokens', label: '仅 Token' },
              { value: 'percent', label: '仅百分比' },
            ],
            label: '显示方式',
            onChange: (next) => update('showTokens', next),
          }),
        ),
        row(
          '刷新频率',
          '',
          h(SegmentedControl, {
            id: 'cm-poll-ms',
            value: form.pollMs,
            options: POLL_MS_VALUES.map((ms) => ({ value: ms, label: String(ms / 1000) + ' 秒' })),
            label: '刷新频率',
            onChange: (next) => update('pollMs', next),
          }),
        ),
        row(
          '窗口容量',
          'M tokens；只影响百分比展示',
          h(RangeSlider, {
            label: '窗口容量',
            value: Math.round((form.window / 1000000) * 10) / 10,
            min: 50,
            max: 1000,
            step: 25,
            unit: 'M tokens',
            onChange: (v) => update('window', Math.round(v * 1000000)),
          }),
        ),
        row(
          '进度条长度',
          'px；同时决定下方预览条的长度',
          h(RangeSlider, {
            label: '进度条长度',
            value: form.barLength,
            min: 120,
            max: 400,
            step: 10,
            unit: 'px',
            disabled: !form.showBar,
            onChange: (v) => update('barLength', Math.round(v)),
          }),
        ),
        h(
          'div',
          { className: '__cm-setting __cm-setting-block' + (form.showBar ? '' : ' is-disabled') },
          h(
            'div',
            { className: '__cm-setting-label' },
            h('span', null, '阈值预览'),
            h('span', { className: '__cm-setting-hint' }, '拖拽三角或直接改 M / %；三点依次递增'),
          ),
          h(
            'div',
            { className: '__cm-setting-ctl __cm-preview-col' },
            form.showBar
              ? h(ThresholdPreview, { form, update })
              : h('div', { className: '__cm-setting-hint' }, '进度条已关闭；打开「顶部进度条」后可调整阈值。'),
          ),
        ),
        row('侧栏标题着色', '按同一口径把会话标题由黄变红', toggle('tintSidebar', '侧栏标题着色')),
        row('标记停用按钮', '会话行尾「∅」按钮的显示开关', toggle('showDisable', '标记停用按钮')),
        row('预警颜色', '黄区文字与侧栏标题的颜色', colorInput('warnColor')),
        row('危险颜色', '红区文字与侧栏标题的颜色', colorInput('dangerColor')),
        h('div', { className: '__cm-settings-group' }, '交接'),
        row('交接指令', '关闭后 /handoff 与交接文件命令不可用', toggle('handoffEnabled', '交接指令')),
        h(
          'div',
          { className: '__cm-setting __cm-setting-block' },
          h(
            'div',
            { className: '__cm-setting-label' },
            h('span', null, '交接后旧对话'),
            h('span', { className: '__cm-setting-hint' }, 'handoff 执行完后对旧对话的处理'),
          ),
          h(
            'div',
            { className: '__cm-handoff-seg' + (form.handoffOldAction === 'archive' ? ' is-archive' : '') },
            h(SegmentedControl, {
              id: 'cm-handoff-old-action',
              value: form.handoffOldAction,
              options: [
                { value: 'none', label: '不处理' },
                { value: 'mark', label: '标记停用' },
                { value: 'archive', label: '归档会话' },
              ],
              label: '交接后旧对话',
              onChange: (next) => {
                if (next === 'mark' && !form.showDisable) return
                userPicked.current = true
                update('handoffOldAction', next)
              },
            }),
          ),
        ),
        h(
          'div',
          { className: '__cm-setting __cm-setting-block __cm-prompt-block' },
          h(
            'div',
            { className: '__cm-setting-label' },
            h('span', null, '交接提示词'),
            h('span', { className: '__cm-setting-hint' }, '固定头由程序给出、不可改；框内只改要求段；留空用默认。变量运行时替换。'),
          ),
          h(
            'div',
            { className: '__cm-setting-ctl __cm-prompt-col' },
            h(
              'div',
              { className: '__cm-prompt-custom-row' },
              h(Switch, {
                checked: Boolean(form.promptCustomEnabled),
                label: '自定义提示词',
                onChange: (next) => update('promptCustomEnabled', next),
              }),
              h('span', { className: '__cm-prompt-badge' }, '实验性'),
              h(
                'span',
                { className: '__cm-prompt-custom-hint' },
                form.promptCustomEnabled
                  ? '编辑内容会替换内置要求段，固定头不变。'
                  : '已关闭：使用内置要求段；已保存的自定义内容保留但不生效。',
              ),
            ),
            h(
              'div',
              { className: '__cm-prompt-row __cm-prompt-two-col' },
              h(
                'div',
                { className: '__cm-prompt-side' },
                h('div', { className: '__cm-prompt-label' }, '旧对话：生成交接文件'),
                promptVars(['path', 'permission', 'mode']),
              ),
              h(
                'div',
                { className: '__cm-prompt-main' },
                h('pre', { className: '__cm-prompt-fixed' }, HANDOFF_OLD_FIXED),
                h('textarea', {
                  className: '__cm-prompt',
                  rows: 9,
                  disabled: promptsLocked,
                  value: form.handoffOldPrompt || HANDOFF_OLD_BODY_DEFAULT,
                  onChange: (event) => update('handoffOldPrompt', event.target.value),
                }),
                legacyPromptNote('handoffOldPrompt'),
              ),
            ),
            h(
              'div',
              { className: '__cm-prompt-row __cm-prompt-two-col' },
              h(
                'div',
                { className: '__cm-prompt-side' },
                h('div', { className: '__cm-prompt-label' }, '新对话：引导读取交接文件'),
                promptVars(['path', 'title', 'mode', 'cwd', 'agents']),
              ),
              h(
                'div',
                { className: '__cm-prompt-main' },
                h('pre', { className: '__cm-prompt-fixed' }, HANDOFF_NEW_FIXED),
                h('textarea', {
                  className: '__cm-prompt',
                  rows: 3,
                  disabled: promptsLocked,
                  value: form.handoffNewPrompt || HANDOFF_NEW_BODY_DEFAULT,
                  onChange: (event) => update('handoffNewPrompt', event.target.value),
                }),
                legacyPromptNote('handoffNewPrompt'),
              ),
            ),
          ),
        ),
        h('div', { className: '__cm-settings-group' }, '数据源'),
        row(
          '从 dsh-context 获取数据',
          available.context ? '' : '未检测到 dsh-context 插件',
          sourceToggle('sourceContext', available.context),
        ),
        row(
          '从 dsh-cost-meter 获取数据',
          available.costMeter ? '' : '未检测到 dsh-cost-meter 插件',
          sourceToggle('sourceCostMeter', available.costMeter),
        ),
        h(
          'div',
          { className: '__cm-settings-foot' },
          h(
            'div',
            { className: '__cm-action-seg __cm-settings-actions' },
            h(
              'button',
              {
                type: 'button',
                className: '__cm-action-btn is-save' + (flash ? ' is-saved' : ''),
                disabled: saving || !dirty,
                onClick: () => save(),
              },
              saving ? '保存中…' : !dirty ? '已是最新' : flash ? '已保存' : '保存设置',
            ),
            h(
              'button',
              {
                type: 'button',
                className: '__cm-action-btn is-reset',
                disabled: saving,
                onClick: reset,
              },
              '恢复默认设置',
            ),
          ),
          error ? h('span', { className: '__cm-settings-status is-bad' }, error) : null,
        ),
      )
    }

    return {
      derive: { subjectName },
      inject: ['slots'],
      apply(ctx) {
        try {
          console.info('[dsh-usage-bar] client bundle 0.5.11 loaded')
        } catch {}
        runtimeCtx = ctx
        // 插件详情页下方「配置」卡：显示、刷新频率与阈值，保存后写入 tint.json。
        ctx.slots.inject('plugins.detail.section', () =>
          ctx.slots.register(
            { name: 'plugins.detail.section', id: 'context-meter-settings', order: 10 },
            SettingsSection,
          ),
        )
        // 详情页标题右侧：检测到新版本时显示「有可用更新」。
        ctx.slots.inject('plugins.detail.actions', () =>
          ctx.slots.register(
            { name: 'plugins.detail.actions', id: 'context-meter-update', order: 0 },
            UpdateBadge,
          ),
        )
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
              if (Number.isFinite(Number(body.green))) tintConfig.green = Number(body.green)
              if (typeof body.showBar === 'boolean') tintConfig.showBar = body.showBar
              if (body.showTokens === 'both' || body.showTokens === 'tokens' || body.showTokens === 'percent') {
                tintConfig.showTokens = body.showTokens
              }
              if (POLL_MS_VALUES.indexOf(Number(body.pollMs)) >= 0) tintConfig.pollMs = Number(body.pollMs)
              if (typeof body.tintSidebar === 'boolean') tintConfig.tintSidebar = body.tintSidebar
              if (typeof body.showDisable === 'boolean') tintConfig.showDisable = body.showDisable
              if (typeof body.colorHint === 'boolean') tintConfig.colorHint = body.colorHint
              if (typeof body.handoffEnabled === 'boolean') tintConfig.handoffEnabled = body.handoffEnabled
              if (typeof body.promptCustomEnabled === 'boolean') tintConfig.promptCustomEnabled = body.promptCustomEnabled
              if (body.handoffOldAction === 'none' || body.handoffOldAction === 'archive' || body.handoffOldAction === 'mark') {
                tintConfig.handoffOldAction = body.handoffOldAction
              }
              if (typeof body.handoffOldPrompt === 'string') tintConfig.handoffOldPrompt = body.handoffOldPrompt
              if (typeof body.handoffNewPrompt === 'string') tintConfig.handoffNewPrompt = body.handoffNewPrompt
              if (typeof body.sourceContext === 'boolean') tintConfig.sourceContext = body.sourceContext
              if (typeof body.sourceCostMeter === 'boolean') tintConfig.sourceCostMeter = body.sourceCostMeter
              for (const fn of disabledListeners) fn()
              if (Number.isFinite(Number(body.window)) && Number(body.window) > 0) {
                tintConfig.window = Number(body.window)
              }
              if (Number.isFinite(Number(body.barLength)) && Number(body.barLength) > 0) {
                tintConfig.barLength = Number(body.barLength)
              }
              if (isHexColor(body.warnColor)) tintConfig.warnColor = body.warnColor
              if (isHexColor(body.dangerColor)) tintConfig.dangerColor = body.dangerColor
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
