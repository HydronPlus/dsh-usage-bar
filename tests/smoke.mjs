// 离线冒烟测试：不启动 DSH，直接模拟 loader 契约，验证两个半边都能正常装载。
import assert from 'node:assert'

// ---------- host 半边 ----------
const host = await import('../src/index.js')
assert.equal(host.name, 'context-meter')
assert.equal(typeof host.apply, 'function')

const routes = {}
const commands = []
const fakeCtx = {
  effect(fn) {
    const cleanup = fn()
    assert.equal(typeof cleanup, 'function', 'apply 顶层 effect 应返回清理函数')
    return cleanup
  },
  on(event, handler) {
    assert.equal(typeof handler, 'function', `事件 ${event} 应有处理函数`)
    return () => {}
  },
  get(name) {
    assert.equal(typeof name, 'string', 'ctx.get 应传服务名')
    return undefined
  },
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
assert.equal((await setFull.handler({ agent: { id: 'sess-abc' } })).kind, 'success')
assert.equal((await setFile.handler({ agent: { id: 'sess-abc' } })).kind, 'success')
assert.equal((await setFull.handler({ agent: {} })).kind, 'error', '拿不到会话 id 应报错')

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

// tint 配置：文件里缺颜色字段时也要补齐为合法 hex
const tintRoute = routes['/context-meter/tint']
assert.ok(tintRoute, '应注册 tint 配置路由')
status = 0
body = ''
await tintRoute.handler({ method: 'GET', url: '/context-meter/tint' }, fakeRes)
assert.equal(status, 200)
const tint = JSON.parse(body)
assert.equal(tint.ok, true)
assert.match(tint.warnColor, /^#[0-9a-f]{6}$/, 'warnColor 应为 #rrggbb')
assert.match(tint.dangerColor, /^#[0-9a-f]{6}$/, 'dangerColor 应为 #rrggbb')
assert.ok(tint.window > 0, '上限应为正数')
console.log('host ok: tint =', tint.warnColor, tint.dangerColor, '| window =', tint.window)

// 配置归一化与补丁校验（host 与冒烟测试共用 src/lib/tint-settings.js）
const { TINT_DEFAULT, POLL_MS_VALUES, normalizeTintConfig, toPatch, validatePatch } = await import(
  '../src/lib/tint-settings.js'
)
assert.equal(TINT_DEFAULT.pollMs, 4000, '默认轮询 4 秒')
assert.deepEqual([...POLL_MS_VALUES], [2000, 4000, 6000, 10000], '轮询候选值')

const fixed = normalizeTintConfig({ window: 5e6, warn: 95, danger: 10, pollMs: 1234, showTokens: 'nope' })
assert.equal(fixed.window, 500000000, '窗口低于 50M 回退默认')
assert.equal(fixed.warn, 60, 'warn/danger 颠倒回退默认')
assert.equal(fixed.danger, 80)
assert.equal(fixed.pollMs, 4000, '非法轮询回退默认')
assert.equal(fixed.showTokens, 'both', '非法显示模式回退默认')
assert.equal(fixed.showBar, true)
assert.equal(fixed.green, 40, 'green 默认 40')
assert.equal(fixed.barLength, 180, 'barLength 默认 180')

const safe = normalizeTintConfig({
  window: 600000000,
  warn: 50,
  danger: 85,
  green: 30,
  barLength: 240,
  showBar: false,
  showTokens: 'percent',
  tintSidebar: false,
  showDisable: false,
})
assert.equal(safe.window, 600000000)
assert.equal(safe.warn, 50)
assert.equal(safe.danger, 85)
assert.equal(safe.green, 30)
assert.equal(safe.barLength, 240)
assert.equal(safe.showBar, false)
assert.equal(safe.showTokens, 'percent')
assert.equal(safe.tintSidebar, false)
assert.equal(safe.showDisable, false)

const base = normalizeTintConfig({})
assert.equal(base.promptCustomEnabled, false, '自定义提示词开关默认关闭')
assert.equal(normalizeTintConfig({ promptCustomEnabled: true }).promptCustomEnabled, true, '显式开启应保留')
assert.equal(toPatch(base).promptCustomEnabled, false, 'toPatch 应带开关字段')
const validPatch = {
  showBar: false,
  showTokens: 'tokens',
  pollMs: 6000,
  window: 800000000,
  warn: 50,
  danger: 90,
  green: 45,
  barLength: 260,
  tintSidebar: false,
  showDisable: false,
  colorHint: true,
  handoffEnabled: true,
  promptCustomEnabled: false,
  handoffOldAction: 'mark',
  handoffOldPrompt: '',
  handoffNewPrompt: '',
  sourceContext: true,
  sourceCostMeter: true,
}
assert.equal(validatePatch(validPatch, base).ok, true, '完整合法补丁应通过')
assert.equal(validatePatch({ ...validPatch, handoffOldAction: 'later' }, base).ok, false, '非法旧对话处理选项拒绝')
assert.equal(validatePatch({ ...validPatch, handoffOldPrompt: 'x'.repeat(4001) }, base).ok, false, '超长交接提示词拒绝')
assert.equal(validatePatch({ ...validPatch, sourceContext: 'yes' }, base).ok, false, '数据源开关必须是布尔值')
assert.equal(validatePatch({ ...validPatch, green: 65 }, base).ok, false, 'green 超过上限拒绝')
assert.equal(validatePatch({ ...validPatch, green: 58 }, base).ok, false, 'green 离 warn 太近拒绝')
assert.equal(validatePatch({ ...validPatch, barLength: 100 }, base).ok, false, 'barLength 过小拒绝')
assert.equal(validatePatch({ ...validPatch, barLength: 401 }, base).ok, false, 'barLength 过大拒绝')
assert.equal(validatePatch({ ...validPatch, window: 1000000001 }, base).ok, false, 'window 超过 1000M 拒绝')
assert.equal(validatePatch({}, base).ok, false, '缺字段的补丁应拒绝')
assert.equal(
  validatePatch({ ...validPatch, promptCustomEnabled: 'yes' }, base).ok,
  false,
  '自定义提示词开关必须是布尔值',
)
assert.equal(validatePatch(null, base).ok, false, '非对象补丁应拒绝')
assert.equal(
  validatePatch(
    { showBar: true, showTokens: 'none', pollMs: 4000, window: 5e8, warn: 60, danger: 80, green: 40, barLength: 180, tintSidebar: true, showDisable: true, colorHint: true, handoffEnabled: true, promptCustomEnabled: false, handoffOldAction: 'mark', handoffOldPrompt: '', handoffNewPrompt: '', sourceContext: true, sourceCostMeter: true },
    base,
  ).error,
  'showTokens 只能是 both / tokens / percent',
)
assert.equal(
  validatePatch(
    { showBar: true, showTokens: 'both', pollMs: 1234, window: 5e8, warn: 60, danger: 80, green: 40, barLength: 180, tintSidebar: true, showDisable: true, colorHint: true, handoffEnabled: true, promptCustomEnabled: false, handoffOldAction: 'mark', handoffOldPrompt: '', handoffNewPrompt: '', sourceContext: true, sourceCostMeter: true },
    base,
  ).ok,
  false,
  '非法轮询值应拒绝',
)
console.log('host ok: tint 归一化与补丁校验')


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
assert.equal(captured.id, 'dsh-usage-bar')

const fakeReact = {
  createElement: (...args) => ({ type: args[0], props: args[1] }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
}
const fakePrimitives = {
  Button: (props) => ({ type: 'button', props }),
  Switch: (props) => ({ type: 'switch', props }),
  SegmentedControl: (props) => ({ type: 'segmented', props }),
}
const mod = captured.factory((name) => {
  if (name === 'react') return fakeReact
  if (name === 'react-dom') return { createPortal: (node) => node }
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return fakePrimitives
  throw new Error('unexpected require: ' + name)
})
assert.deepEqual(mod.inject, ['slots'])

// 插件详情页 subject 识别：bundle / row 取 pkg.name，item 取 id，作用域名兼容。
assert.equal(mod.derive.subjectName({ kind: 'bundle', pkg: { name: 'dsh-usage-bar' } }), 'dsh-usage-bar')
assert.equal(mod.derive.subjectName({ kind: 'bundle', pkg: { name: '@scope/dsh-usage-bar' } }), '@scope/dsh-usage-bar')
assert.equal(mod.derive.subjectName({ kind: 'row', pkg: { name: 'dsh-usage-bar' }, row: { rowId: 'context-meter' } }), 'dsh-usage-bar')
assert.equal(mod.derive.subjectName({ kind: 'item', id: 'dsh-usage-bar' }), 'dsh-usage-bar')
assert.equal(mod.derive.subjectName('dsh-usage-bar'), 'dsh-usage-bar')
assert.equal(mod.derive.subjectName(null), '')

let registrations = []
mod.apply({
  effect(fn) {
    const cleanup = fn()
    assert.equal(typeof cleanup, 'function', '样式注入应返回清理函数')
  },
  slots: {
    inject(name, cb) {
      const effect = cb()
      // 真实 DSH 的 slots.inject 回调是「同步返回 disposer」的普通函数；
      // 传 generator 时运行时不会展开，注册会静默丢失——这里直接报错防回归。
      assert.equal(typeof effect, 'function', name + ' 的 slots.inject 回调必须返回 disposer')
    },
    register(config, component) {
      registrations.push({ config, component })
      return () => {}
    },
  },
})

const sectionReg = registrations.find((r) => r.config.name === 'plugins.detail.section')
assert.ok(sectionReg, '应注册插件详情页配置区槽位')
assert.equal(sectionReg.config.id, 'context-meter-settings')
assert.equal(typeof sectionReg.component, 'function')

const updateReg = registrations.find((r) => r.config.name === 'plugins.detail.actions')
assert.ok(updateReg, '应注册详情页「有可用更新」槽位')
assert.equal(updateReg.config.id, 'context-meter-update')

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
// 顶栏纯函数：阈值换算、警示区位置、颜色合法性与交接引导清单
const helpers = headerReg.component.helpers
assert.ok(helpers, 'header 组件应暴露 helpers 供测试')
assert.equal(helpers.clampPct(-1, 0), 0, '负数百分比应收敛到 0')
assert.equal(helpers.clampPct(120, 0), 100, '超过 100 应收敛到 100')
assert.equal(helpers.clampPct(Number.NaN, 7), 7, '非数字应回退')
assert.equal(helpers.isHexColor('#E6A700'), true)
assert.equal(helpers.isHexColor('red'), false)
const zone = helpers.zoneStyle(60, 80, '#e6a700')
assert.equal(zone.left, '60%')
assert.equal(zone.width, '20%')
assert.ok(String(zone.backgroundImage).includes('rgba(230,167,0,'), '警示区应使用配置颜色')
const green = helpers.greenZone()
assert.equal(green.left, '0%')
assert.equal(green.width, '40%')
assert.ok(String(green.backgroundImage).includes('rgba(63,185,80,'), '绿色档未覆盖段应使用绿色斜纹')
const boot = helpers.buildBootstrapPrompt('C:/tmp/handoff.md', 'C:/proj', '~/.dsh/AGENTS.md')
assert.ok(!boot.includes('/Config/'), '引导清单不应再出现旧 Config 路径')
assert.ok(boot.includes('AGENTS.md（若存在）'), '引导清单应标注项目文件可能不存在')
const bootFull = helpers.buildBootstrapPrompt('/a/handoff.md', '/p', '/g/AGENTS.md', 'Create #2', '标准')
assert.ok(bootFull.includes('Create #2'), '引导清单应写明新会话标题')
assert.ok(bootFull.includes('标准'), '引导清单应写明继承的工作模式')
assert.ok(bootFull.includes('第一轮'), '引导清单应说明第一轮只读')
assert.ok(bootFull.includes('第二轮'), '引导清单应把删除交接文件排到第二轮')
assert.ok(
  !bootFull.includes('读完并完成交接工作后，请删除'),
  '引导清单不应再要求读完就删，避免第一轮只读时申请删除',
)
const write = helpers.buildWritePrompt('C:/tmp/h.md', 'danger-full-access', 'standard')
assert.ok(write.includes('执行 handoff 时的权限：danger-full-access'), '交接词应写明执行时的权限')
assert.ok(write.includes('工作模式：standard'), '交接词应写明工作模式')
assert.ok(!write.includes('undefined'), '交接词不应出现 undefined')
const writeNull = helpers.buildWritePrompt('C:/tmp/h.md', 'danger-full-access', 'standard', null)
assert.equal(writeNull, write, '开关关闭（null）应与默认要求段一致')
// 交接提示词：固定头不可编辑、框内段可改，变量统一 [/name] 写法
const fixedHead = '请把本次对话的工作交接内容写成一份 Markdown 文档，保存到这个绝对路径：'
assert.ok(write.startsWith(fixedHead + '\nC:/tmp/h.md'), '旧对话提示词第一行应是固定头，第二行是路径')
assert.equal(write.split(fixedHead).length - 1, 1, '固定头只出现一次，不重复拼接')
assert.ok(write.includes('\n\n要求：'), '固定头与要求段之间应有空行')
assert.ok(!write.includes('[/'), '默认提示词不应残留 [/变量]')
assert.ok(!write.includes('{filePath}'), '默认提示词不应残留 {filePath}')
const bootDefault = helpers.buildBootstrapPrompt('/a/handoff.md', '/p', '/g/AGENTS.md', 'T #1', 'standard')
assert.ok(bootDefault.startsWith('这是一个从上一个对话接续的新对话。'), '新对话提示词应以固定引导句开头')
assert.ok(bootDefault.includes('1. /g/AGENTS.md'), '读取清单应填入全局 AGENTS 路径')
assert.ok(bootDefault.includes('2. /p/AGENTS.md（若存在）'), '读取清单应填入项目 AGENTS 路径')
assert.ok(bootDefault.includes('交接文件（上一个对话的工作总结）：\n/a/handoff.md'), '交接文件路径应替换')
assert.ok(bootDefault.includes('你的会话标题将由系统命名为「T #1」。'), '标题变量应替换')
assert.ok(bootDefault.includes('继承的工作模式：standard'), '模式变量应替换')
assert.ok(!bootDefault.includes('[/'), '默认新对话提示词不应残留 [/变量]')
assert.equal(bootDefault.split('这是一个从上一个对话接续的新对话。').length - 1, 1, '新对话固定头只出现一次')
const customWrite = helpers.buildWritePrompt('D:/h.md', 'read-only', 'ptc', '要求：\n1. 自定义 [/path] 与 {agentPreset}')
assert.ok(customWrite.startsWith(fixedHead + '\nD:/h.md'), '自定义要求段不应替换固定头')
assert.ok(customWrite.includes('1. 自定义 D:/h.md 与 ptc'), '自定义段应同时支持 [/path] 与旧 {agentPreset}')
assert.ok(!customWrite.includes('3. 额外注明'), '自定义段不应混入默认条目')
const legacyWrite = helpers.buildWritePrompt('E:/h.md', 'read-only', 'ptc', fixedHead + '\n{filePath}\n要求：\n1. 旧版整段自定义')
assert.equal(
  legacyWrite,
  fixedHead + '\nE:/h.md\n要求：\n1. 旧版整段自定义',
  '旧版整段自定义应原样生效，不重复拼固定头',
)
assert.ok(helpers.isLegacyWholePrompt(fixedHead + '\n...'), '应识别旧版整段自定义')
assert.ok(!helpers.isLegacyWholePrompt('要求：\n1. 自定义'), '普通要求段不应被判为旧版整段')
assert.equal(
  helpers.applyHandoffVars('[/path]|{filePath}|[/title]', { path: '/x', title: '' }),
  '/x|/x|',
  '变量与旧占位符都应替换，空值替空串',
)
const legacyBoot = helpers.buildBootstrapPrompt(
  'F:/h.md',
  'F:/p',
  '/g/A.md',
  'T',
  'std',
  '这是一个从上一个对话接续的新对话。\n{filePath} / {cwd} / {title}',
)
assert.ok(legacyBoot.includes('F:/h.md / F:/p / T'), '旧版新对话整段自定义仍解析旧占位符')
assert.equal(legacyBoot.split('这是一个从上一个对话接续的新对话。').length - 1, 1, '旧版整段不重复拼固定头')
const bootNoCwd = helpers.buildBootstrapPrompt('/a/h.md', '', '', '', 'standard')
assert.ok(!bootNoCwd.includes('[/cwd]'), '缺省的可选行应整行移除，而不是留占位')
assert.ok(!bootNoCwd.includes('[/title]'), '缺省标题行应整行移除')
// 工作模式读取：快照里真实字段是 projectionValues.agentPreset
assert.equal(
  helpers.agentPresetOfSnapshot({ a: { projectionValues: { agentPreset: 'ptc' } } }, 'a'),
  'ptc',
  '应优先读 projectionValues.agentPreset',
)
assert.equal(helpers.agentPresetOfSnapshot({ a: { agentPreset: 'standard' } }, 'a'), 'standard', '应兼容旧的顶层字段')
assert.equal(helpers.agentPresetOfSnapshot({}, 'a'), '', '读不到时返回空串')
// 交接词里的权限值可能带格式，收尾前必须清洗成合法预设名
assert.equal(helpers.normalizePreset('**danger-full-access**。'), 'danger-full-access', '应清洗加粗与句号')
assert.equal(helpers.normalizePreset('`read-only`'), 'read-only', '应清洗反引号')
assert.equal(helpers.normalizePreset('随便写的'), '', '未知值应返回空串')
assert.equal(helpers.warnText(), 'dsh-usage-bar', '顶栏警告文案')
assert.equal(helpers.backfillLabel(), '统计历史Tokens', '回填按钮文案')
assert.equal(helpers.progressText(0.456), '46%', '回填进度应按百分比取整')
assert.equal(helpers.bannerTop(0), 48, '量不到 tab 行时回退 48px')
assert.equal(helpers.bannerTop(52), 62, '警告条应在 tab 行下方 10px')
assert.equal(helpers.bannerTop(undefined), 48, '非数字回落 48px')
assert.equal(helpers.handoffStepText(0, 9), '已完成：0/9', '确认时进度为 0')
assert.equal(helpers.handoffStepText(1, 9), '已完成：1/9', '已完成步数从 0 递增')
assert.equal(helpers.handoffStepText(9, 9), '已完成：9/9', '最后一步为满进度')
assert.equal(helpers.handoffCountdown(3), '此窗口将在（倒数 3s）后关闭')
assert.equal(helpers.handoffCountdown(0), '此窗口将在（倒数 0s）后关闭')
assert.equal(helpers.handoffReserveHeight(700, 800), 104)
assert.equal(helpers.handoffReserveHeight(800, 800), 4)
assert.equal(helpers.handoffReserveHeight(Number.NaN, 800), 0)
assert.equal(helpers.handoffDialogTop(800, 120), 674)
assert.equal(helpers.handoffDialogTop(0, 120), 0)
assert.equal(helpers.handoffDialogTop(20, 120), 8)
console.log('client ok: helpers clamp/zone/green/banner/progress/bootstrap/backfill')

// 自采用量存储：纯累加、非法值忽略、落盘后可重新加载
const { createUsageStore, foldUsage, toInputTokens } = await import('../src/lib/usage-store.js')
const record = foldUsage(null, {
  inputTokens: 10,
  cacheReadTokens: 3,
  cacheWriteTokens: 2,
  outputTokens: 5,
})
assert.equal(record.input, 10)
assert.equal(record.cacheRead, 3)
assert.equal(record.cacheWrite, 2)
assert.equal(record.output, 5)
assert.equal(record.requests, 1)
assert.equal(toInputTokens(record), 13, '累计计费输入 = input + cacheRead')
const again = foldUsage(record, { inputTokens: 1, cacheReadTokens: -5, outputTokens: 2 })
assert.equal(again.input, 11)
assert.equal(again.cacheRead, 3, '非法/负数不应累加')
assert.equal(again.requests, 2)

const { mkdtemp, rm } = await import('node:fs/promises')
const { tmpdir } = await import('node:os')
const { join: joinPath } = await import('node:path')
const dir = await mkdtemp(joinPath(tmpdir(), 'dsh-usage-bar-'))
try {
  const file = joinPath(dir, 'usage.json')
  const store = createUsageStore({ file, flushMs: 0 })
  store.load()
  assert.equal(store.fold('', { inputTokens: 1 }), null, '空 sessionId 应忽略')
  const saved = store.fold('session-abc', { inputTokens: 9, cacheReadTokens: 2, outputTokens: 4 })
  assert.equal(saved.input, 9)
  assert.equal(store.size(), 1)
  assert.equal(store.getByAny(['abc']).input, 9, '应兼容 session- 前缀')
  assert.ok(store.flush(), '落盘应成功')
  store.dispose()

  const reloaded = createUsageStore({ file })
  reloaded.load()
  assert.equal(reloaded.size(), 1, '重新加载应恢复会话')
  assert.equal(reloaded.get('session-abc').cacheRead, 2)
  assert.equal(reloaded.get('session-abc').requests, 1)
  assert.equal(reloaded.lastError(), null)
  const savedRecord = reloaded.get('session-abc')
  assert.equal(savedRecord.historyApplied, false, '新记录默认未回填')
  assert.ok(savedRecord.firstSeenAt > 0, '应记录首次写入时间')
  assert.ok(reloaded.startedAt() > 0, 'store 应有启动时间')

  const merged = reloaded.setBaseline('abc', { input: 100, cacheRead: 50, output: 10, requests: 5 })
  assert.equal(merged.input, 100)
  assert.equal(merged.historyApplied, true, '回填后应标记已回填')
  assert.equal(toInputTokens(merged), 150)
  const lower = reloaded.setBaseline('abc', { input: 20, cacheRead: 1 })
  assert.equal(lower.input, 100, '回填基线不应把已有值调小')
  assert.equal(lower.requests, 5)
  reloaded.dispose()
} finally {
  await rm(dir, { recursive: true, force: true })
}
console.log('client ok: usage-store fold/persist')

// 回填扫描：构造两帧 zstd 日志，累加 usage 并回报进度
const { zstdCompressSync } = await import('node:zlib')
const { writeFile: writeFileAsync } = await import('node:fs/promises')
const { scanSessionUsage } = await import('../src/lib/usage-backfill.js')
const { needsBackfill } = await import('../src/lib/usage-migration.js')

const logDir = await mkdtemp(joinPath(tmpdir(), 'dsh-usage-backfill-'))
try {
  const logFile = joinPath(logDir, 'session.v4.jsonl.zstd')
  const frame = (obj) =>
    zstdCompressSync(Buffer.from(JSON.stringify(obj) + '\n', 'utf8'))
  const frames = [
    frame({ type: 'assistant/message', data: { usage: { inputTokens: 4, cacheReadTokens: 6 } } }),
    frame({
      type: 'assistant/message',
      data: { usage: { inputTokens: 1, outputTokens: 2, cacheWriteTokens: 3 } },
    }),
    frame({ type: 'user/message', data: {} }),
  ]
  await writeFileAsync(logFile, Buffer.concat(frames))
  let lastProgress = -1
  const scanned = await scanSessionUsage(logFile, {
    onProgress: (p) => {
      lastProgress = p
    },
  })
  assert.equal(scanned.input, 5)
  assert.equal(scanned.cacheRead, 6)
  assert.equal(scanned.output, 2)
  assert.equal(scanned.cacheWrite, 3)
  assert.equal(scanned.requests, 2)
  assert.equal(lastProgress, 1, '扫描进度应到 100%')

  const created = Date.now() - 10 * 60 * 1000
  assert.equal(
    needsBackfill({
      self: { input: 1, historyApplied: false },
      ledger: null,
      bili: null,
      sessionCreatedAt: created,
      startedAt: Date.now(),
    }).needed,
    true,
    '旧对话自采记录应提示回填',
  )
  assert.equal(
    needsBackfill({
      self: { input: 1, historyApplied: true },
      sessionCreatedAt: created,
      startedAt: Date.now(),
    }).needed,
    false,
    '已回填不再提示',
  )
  assert.equal(
    needsBackfill({
      self: { input: 1 },
      ledger: {},
      sessionCreatedAt: created,
      startedAt: Date.now(),
    }).needed,
    false,
    '账本有数据不提示',
  )
  assert.equal(
    needsBackfill({
      self: { input: 1 },
      sessionCreatedAt: Date.now(),
      startedAt: Date.now() - 1000,
    }).needed,
    false,
    '新对话不提示',
  )
  console.log('client ok: backfill scan/migration')
} finally {
  await rm(logDir, { recursive: true, force: true })
}

// host 启动日志：重启 DSH 后 debug.log 末尾应能看到加载版本，排查「host 还是旧版」用。
// 交接词解析：模型写出的值可能带 Markdown 加粗或句号，必须清洗成合法预设名
const { bootLog, parseHandoffDoc } = await import('../src/index.js')
const { readFileSync } = await import('node:fs')
const bootDir = await mkdtemp(joinPath(tmpdir(), 'dsh-usage-boot-'))
try {
  const bootFile = joinPath(bootDir, 'debug.log')
  bootLog(bootFile)
  const line = readFileSync(bootFile, 'utf8').trim()
  assert.match(line, / boot \{/)
  assert.match(line, /"kind":"boot"/)
  assert.match(line, /"version":"\d+\.\d+\.\d+"/, 'boot 日志应带插件版本号')
  assert.match(line, /handoff-plan/, 'boot 日志应列出交接路由')
  const bold = parseHandoffDoc(
    '- 4. 额外注明：执行 handoff 时的权限：**danger-full-access**。\n- 5. 额外注明：工作模式：**cordis**。',
  )
  assert.equal(bold.permission, 'danger-full-access', '交接词权限应去掉 Markdown 加粗与句号')
  assert.equal(bold.agentPreset, 'cordis', '交接词工作模式应去掉 Markdown 加粗')
  const quoted = parseHandoffDoc('执行 handoff 时的权限：`read-only`')
  assert.equal(quoted.permission, 'read-only', '交接词权限应去掉反引号')
  assert.equal(parseHandoffDoc('执行 handoff 时的权限：随便写的').permission, '', '未知权限值应返回空串')
} finally {
  await rm(bootDir, { recursive: true, force: true })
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
