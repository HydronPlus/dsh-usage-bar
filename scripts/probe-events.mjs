/**
 * 一次性探测：打印指定 type 的会话事件（截断显示）。
 *
 * 用法：node scripts/probe-events.mjs <会话文件> <type>[,<type>...]
 */
import { readFileSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

const path = process.argv[2]
const wanted = String(process.argv[3] || 'request/context').split(',')
if (!path) {
  console.error('用法：node scripts/probe-events.mjs <会话文件> <type>[,<type>...]')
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
    // 帧边界误判
  }
  at = buf.indexOf(MAGIC, at + 4)
}

const lines = chunks.join('\n').split('\n').filter((l) => l.trim())
for (const line of lines) {
  let ev
  try {
    ev = JSON.parse(line)
  } catch {
    continue
  }
  if (!wanted.includes(ev.type)) continue
  console.log('=== ' + ev.type + ' seq=' + ev.seq + ' ===')
  console.log(JSON.stringify(ev.data, null, 2).slice(0, 2000))
}
