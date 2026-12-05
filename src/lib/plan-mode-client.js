/**
 * 计划档位的 host 侧客户端。
 *
 * 「轻量 / 全量 / 关闭」不是 DSH 原生能力，而是 dsh-flash-presets 插件
 * 在 host 上注册的 HTTP 端点 `/api/plan-mode/state`。它才有能力同步切换
 * 原生的 `/plan` 与 `/plan off`；只调 `planMode.set()` 不会更新它的档位，
 * 轻量档下一回合仍会重新进入计划模式。
 *
 * 这个模块只做一件事：通过本机 web server 的 origin 调那个端点。
 * 插件没装、origin 拿不到、请求超时都返回 `{ ok: false }`，不抛错，
 * 让交接流程能降级跑完。
 */

const STATE_PATH = '/api/plan-mode/state'
const CLIENT_HEADER = { 'x-plan-mode-client': '1' }
const JSON_HEADER = { 'content-type': 'application/json; charset=utf-8' }

/** 本机 web server 的 origin；拿不到返回空串。 */
function originOf(ctx) {
  try {
    const web = ctx.get('webServer')
    if (web && typeof web.getOrigin === 'function') return String(web.getOrigin() || '')
  } catch {
    // 纯 CLI 启动等没有 web server 的场景
  }
  return ''
}

async function request(ctx, sessionId, init, timeoutMs) {
  const origin = originOf(ctx)
  if (!origin) return { ok: false, reason: 'no-origin' }
  let url
  try {
    url = new URL(STATE_PATH, origin)
  } catch {
    return { ok: false, reason: 'bad-origin' }
  }
  if (sessionId) url.searchParams.set('session', sessionId)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    let body = null
    try {
      body = await res.json()
    } catch {
      body = null
    }
    return { ok: res.ok, status: res.status, body }
  } catch (err) {
    return { ok: false, reason: String((err && err.name) || err) }
  } finally {
    clearTimeout(timer)
  }
}

/** 读某个会话当前的计划档位；只用于诊断与降级判断。 */
export function readPlanState(ctx, sessionId) {
  return request(ctx, sessionId, { method: 'GET' }, 2500)
}

/**
 * 写某个会话的计划档位。
 * tier=off 时额外发一次 `action:"plan-off"`：档位「关闭」只关插件自己开的计划，
 * 用户手动 `/plan` 开的原生计划要显式退出，否则旧对话仍会卡在计划审阅上。
 */
export async function setPlanTier(ctx, sessionId, tier) {
  const written = await request(
    ctx,
    sessionId,
    {
      method: 'POST',
      headers: { ...JSON_HEADER, ...CLIENT_HEADER },
      body: JSON.stringify({ tier }),
    },
    4000,
  )
  if (!written.ok) {
    const body = written.body || {}
    return {
      ok: false,
      tier,
      reason: String(body.message || written.reason || 'HTTP ' + written.status),
    }
  }
  if (tier !== 'off') return { ok: true, tier, native: null }
  const exit = await request(
    ctx,
    sessionId,
    {
      method: 'POST',
      headers: { ...JSON_HEADER, ...CLIENT_HEADER },
      body: JSON.stringify({ action: 'plan-off' }),
    },
    4000,
  )
  return {
    ok: true,
    tier,
    native: exit.ok ? false : String((exit.body && exit.body.message) || exit.reason || 'plan-off-failed'),
  }
}
