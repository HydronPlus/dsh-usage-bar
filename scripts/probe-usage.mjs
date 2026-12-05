/**
 * 一次性探测：从 session.v4.jsonl.zstd 里抽 usage 结构，确认「上下文长度」
 * 在文件里的字段位置。
 *
 * 用法：node scripts/probe-usage.mjs <会话文件路径>
 */
import { readFileSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

const path = process.argv[2]
if (!path) {
  console.error('用法：node scripts/probe-usage.mjs <session.v4.jsonl.zstd>')
  process.exit(1)
}

const buf = readFileSync(path)
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

let at = buf.indexOf(MAGIC)
const chunks = []
while (at >= 0) {
  try {
    chunks.push(zstdDecompressSync(buf.subarray(at)).toString('utf8'))
  } catch {
    // 帧边界误判，跳过
  }
  at = buf.indexOf(MAGIC, at + 4)
}

const text = chunks.join('\n')
const lines = text.split('\n').filter((l) => l.trim())
console.log('文件:', path)
console.log('字节:', buf.length, '| 行数:', lines.length)

const seenUsage = new Set()
for (const m of text.matchAll(/"usage"\s*:\s*\{[^}]*\}/g)) seenUsage.add(m[0])
console.log('--- usage 结构（去重后前 5 条）---')
for (const s of [...seenUsage].slice(0, 5)) console.log(s)

const types = new Map()
for (const line of lines) {
  try {
    const ev = JSON.parse(line)
    const t = ev.type || '?'
    types.set(t, (types.get(t) || 0) + 1)
  } catch {
    // 非 JSON 行忽略
  }
}
console.log('--- 事件类型计数 ---')
console.log([...types.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '=' + v).join(' '))

// 找最后一个带 usage 的事件，打印它的 type 和 usage 字段
let lastUsage = null
for (const line of lines) {
  let ev
  try {
    ev = JSON.parse(line)
  } catch {
    continue
  }
  const found = findUsage(ev)
  if (found) lastUsage = { type: ev.type, seq: ev.seq, usage: found }
}
console.log('--- 最后一个带 usage 的事件 ---')
console.log(JSON.stringify(lastUsage, null, 2).slice(0, 1200))

function findUsage(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return null
  if (node.usage && typeof node.usage === 'object') return node.usage
  for (const key of Object.keys(node)) {
    const hit = findUsage(node[key], depth + 1)
    if (hit) return hit
  }
  return null
}
