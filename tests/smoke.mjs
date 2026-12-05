// 离线冒烟测试：不启动 DSH，直接模拟 loader 契约，验证两个半边都能正常装载。
import assert from 'node:assert'

// ---------- host 半边 ----------
const host = await import('../src/index.js')
assert.equal(host.name, 'context-meter')
assert.equal(typeof host.apply, 'function')

const routes = {}
const commands = []
const fakeCtx = {
  inject(deps, cb) {
    if (deps.includes('webServer')) {
      cb({
        effect(fn) {
          const cleanup = fn()
          assert.equal(typeof cleanup, 'function', 'webServer.register 应返回清理函数')
        },
        webServer: {
          register(r) {
            routes[r.path] = r
            return () => {}
          },
        },
      })
    }
    if (deps.includes('commands')) {
      cb({
        effect(fn) {
          const cleanup = fn()
          assert.equal(typeof cleanup, 'function', 'commands.register 应返回清理函数')
        },
        commands: {
          register(def) {
            commands.push(def)
            return () => {}
          },
        },
      })
    }
  },
}
host.apply(fakeCtx)

assert.equal(commands.length, 2, '应注册两个交接命令')
assert.deepEqual(
  commands.map((c) => c.name).sort(),
  ['handoff', 'handoff-file'],
  '命令名应为 handoff / handoff-file',
)
for (const c of commands) {
  assert.equal(typeof c.description, 'string')
  assert.ok(c.description.length > 0, '命令应有描述')
  assert.equal(typeof c.handler, 'function')
}
console.log('host ok: commands =', commands.map((c) => '/' + c.name).join(', '))

const route = routes['/context-meter/stats']
assert.ok(route, '应注册 stats 路由')
assert.equal(route.kind, 'exact')
assert.equal(route.path, '/context-meter/stats')

const handoffRoute = routes['/context-meter/handoff']
assert.ok(handoffRoute, '应注册 handoff 路由')
assert.equal(handoffRoute.kind, 'exact')

let status = 0
let body = ''
const fakeRes = {
  writeHead(code) {
    status = code
  },
  end(payload) {
    body = payload || ''
  },
}
await route.handler({ method: 'GET', url: '/context-meter/stats?sessionId=test' }, fakeRes)
assert.equal(status, 200, 'GET 应返回 200')
const parsed = JSON.parse(body)
assert.equal(parsed.ok, true)
assert.ok(Array.isArray(parsed.sessions) && parsed.sessions.length > 0, '应能取到 billion-context 会话')
console.log('host ok: sessions =', parsed.sessions.length, '| matched =', Boolean(parsed.session))

status = 0
await route.handler({ method: 'POST', url: '/context-meter/stats' }, { writeHead(c) { status = c }, end() {} })
assert.equal(status, 405)
console.log('host ok: POST -> 405')

// 交接队列：命令登记 -> 路由取走 -> 再取为空
const setFull = commands.find((c) => c.name === 'handoff')
const setFile = commands.find((c) => c.name === 'handoff-file')
assert.equal(setFull.handler({ agent: { id: 'sess-abc' } }).kind, 'success')
assert.equal(setFile.handler({ agent: { id: 'sess-abc' } }).kind, 'success')
assert.equal(setFull.handler({ agent: {} }).kind, 'error', '拿不到会话 id 应报错')

status = 0
body = ''
await handoffRoute.handler({ method: 'GET', url: '/context-meter/handoff?sessionId=sess-abc' }, fakeRes)
const q = JSON.parse(body)
assert.equal(q.requests.length, 2)
assert.deepEqual(q.requests.map((x) => x.kind), ['full', 'file'])

status = 0
body = ''
await handoffRoute.handler({ method: 'GET', url: '/context-meter/handoff?sessionId=sess-abc' }, fakeRes)
assert.equal(JSON.parse(body).requests.length, 0, '取走后队列应清空')

status = 0
await handoffRoute.handler({ method: 'POST', url: '/context-meter/handoff' }, { writeHead(c) { status = c }, end() {} })
assert.equal(status, 405)
console.log('host ok: handoff queue full+file drained, POST -> 405')

// ---------- 停用标记路由 ----------
const disabledRoute = routes['/context-meter/disabled']
assert.ok(disabledRoute, '应注册停用标记路由')

const TEST_ID = '00000000-0000-4000-8000-00000000dead'
const bodyReq = (obj) => {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8')
  return {
    method: 'POST',
    url: '/context-meter/disabled',
    async *[Symbol.asyncIterator]() {
      yield buf
    },
  }
}

status = 0
body = ''
await disabledRoute.handler({ method: 'GET', url: '/context-meter/disabled' }, fakeRes)
assert.equal(status, 200)
assert.equal(JSON.parse(body).ok, true)
assert.ok(Array.isArray(JSON.parse(body).ids), 'GET 应返回 ids 数组')

status = 0
body = ''
await disabledRoute.handler(bodyReq({ id: 'session-' + TEST_ID, disabled: true }), fakeRes)
assert.equal(status, 200)
assert.ok(JSON.parse(body).ids.includes(TEST_ID), 'POST 标记后应出现在 ids 里')

status = 0
body = ''
await disabledRoute.handler(bodyReq({ id: TEST_ID, disabled: false }), fakeRes)
assert.equal(status, 200)
assert.ok(!JSON.parse(body).ids.includes(TEST_ID), 'POST 取消后应从 ids 里移除')

status = 0
await disabledRoute.handler({ method: 'DELETE', url: '/context-meter/disabled' }, fakeRes)
assert.equal(status, 405, '非 GET/POST 应返回 405')

status = 0
body = ''
await disabledRoute.handler(bodyReq({ id: '' }), fakeRes)
assert.equal(status, 400, '缺 id 应返回 400')
console.log('host ok: disabled route GET/POST/405/400')

// handoff 命令会顺手把原会话标记为停用，这里把测试用的 sess-abc 清掉，避免污染 disabled.json
await disabledRoute.handler(bodyReq({ id: 'sess-abc', disabled: false }), fakeRes)

// 账本命中分支：从 cost-meter 账本里取一个真实会话 id，验证合并逻辑
const { readFile } = await import('node:fs/promises')
const { homedir } = await import('node:os')
const { join } = await import('node:path')
let ledgerId = ''
try {
  const raw = JSON.parse(
    await readFile(join(homedir(), '.dsh', 'storages', 'cost-meter', 'ledger.json'), 'utf8'),
  )
  for (const day of Object.values(raw.days || {})) {
    const rows = (day && day.sessions) || []
    if (rows.length) {
      ledgerId = rows[0].id
      break
    }
  }
} catch {
  ledgerId = ''
}
if (ledgerId) {
  status = 0
  body = ''
  await route.handler(
    { method: 'GET', url: '/context-meter/stats?sessionId=' + encodeURIComponent(ledgerId) },
    fakeRes,
  )
  const p = JSON.parse(body)
  assert.equal(p.ok, true)
  assert.ok(p.session, '账本里存在的会话应能匹配到')
  assert.ok(p.session.inputTokens > 0, '累计输入应大于 0')
  console.log(
    'host ok: ledger match =',
    p.session.id.slice(0, 22),
    '| input =',
    (p.session.inputTokens / 1e6).toFixed(2) + 'M',
    '| src =',
    p.session.source,
  )
} else {
  console.log('host skip: 没有可用的 cost-meter 账本，跳过账本命中分支')
}

// ---------- client 半边 ----------
let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(spec) {
      captured = spec
    },
  },
  setInterval: () => 0,
  clearInterval: () => {},
}
const styleEl = { setAttribute() {}, textContent: '', remove() {} }
globalThis.document = {
  createElement: () => styleEl,
  head: { appendChild() {} },
}

await import('../src/client.js')
assert.ok(captured, 'client.js 应通过 __ModuleLoader__.load 注册')
assert.equal(captured.id, '@local/context-meter')

const fakeReact = {
  createElement: (...args) => ({ type: args[0], props: args[1] }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
}
const mod = captured.factory((name) => {
  if (name === 'react') return fakeReact
  throw new Error('unexpected require: ' + name)
})
assert.deepEqual(mod.inject, ['slots'])

let registrations = []
mod.apply({
  effect(fn) {
    const cleanup = fn()
    assert.equal(typeof cleanup, 'function', '样式注入应返回清理函数')
  },
  slots: {
    inject(name, cb) {
      cb()
    },
    register(config, component) {
      registrations.push({ config, component })
      return () => {}
    },
  },
})

const headerReg = registrations.find((r) => r.config.name === 'conversation.session.header.actions')
const sidebarReg = registrations.find((r) => r.config.name === 'sidebar.session.row.leading')
const actionReg = registrations.find((r) => r.config.name === 'sidebar.workspaces.session.row.action')
assert.ok(headerReg, '应注册头部进度条槽位')
assert.ok(sidebarReg, '应注册左侧栏着色槽位')
assert.ok(actionReg, '应注册行尾「标记停用」按钮槽位')
assert.equal(headerReg.config.id, 'context-meter')
assert.equal(headerReg.config.order, 2, '应排在费用明细(1)之后、子智能体(10)之前')
assert.equal(sidebarReg.config.id, 'context-meter-sidebar')
assert.equal(actionReg.config.id, 'context-meter-disable')
assert.equal(actionReg.config.order, -100, '按钮应排在同一槽位最前')
assert.equal(typeof actionReg.component, 'function')
assert.equal(typeof actionReg.component.derive.toggleDisabled, 'function')
assert.ok(actionReg.component.derive.disabledSet instanceof Set)
assert.equal(typeof headerReg.component, 'function')
assert.equal(typeof headerReg.component.nextTitle, 'function')
assert.equal(typeof sidebarReg.component.derive, 'object')
assert.equal(typeof sidebarReg.component.derive.sidOf, 'function')
assert.equal(typeof sidebarReg.component.derive.paintRow, 'function')
const cases = [
  ['Create', 'Create #2'],
  ['Create #1', 'Create #2'],
  ['Create #2', 'Create #3'],
  ['Create #9', 'Create #10'],
  ['上下文与累计用量', '上下文与累计用量 #2'],
  ['  空白  ', '空白 #2'],
]
for (const [input, want] of cases) {
  assert.equal(headerReg.component.nextTitle(input), want, 'nextTitle(' + input + ')')
}
console.log(
  'client ok: slots =',
  registrations.map((r) => r.config.name).join(' + '),
  '| header order =',
  headerReg.config.order,
  '| nextTitle cases =',
  cases.length,
)
console.log('SMOKE PASS')
