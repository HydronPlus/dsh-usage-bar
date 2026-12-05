/**
 * 一次性探测：只读文件尾部，验证能否解出最后的 usage 与 title。
 *
 * 用法：node scripts/probe-tail.mjs <会话文件> [尾部分节字节数]
 */
import { openSync, readSync, closeSync, statSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

const path = process.argv[2]
const tailBytes = Number(process.argv[3] || 64 * 1024)
if (!path) {
  console.error('用法：node scripts/probe-tail.mjs <会话文件> [tailBytes]')
  process.exit(1)
}

const size = statSync(path).size
const start = Math.max(0, size - tailBytes)
const fd = openSync(path, 'r')
const buf = Buffer.alloc(size - start)
readSync(fd, buf, 0, buf.length, start)
closeSync(fd)

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const offsets = []
let at = buf.indexOf(MAGIC)
while (at >= 0) {
  offsets.push(at)
  at = buf.indexOf(MAGIC, at + 4)
}

let lines = []
for (const off of offsets) {
  try {
    const text = zstdDecompressSync(buf.subarray(off)).toString('utf8')
    for (const l of text.split('\n')) if (l.trim()) lines.push(l)
  } catch {
    // 帧被尾部边界截断，跳过
  }
}

console.log('文件大小:', size, '| 读尾部:', buf.length, '| 帧:', offsets.length, '| 可解行:', lines.length)

let lastUsage = null
let lastTitle = null
let window = null
for (const line of lines) {
  let ev
  try {
    ev = JSON.parse(line)
  } catch {
    continue
  }
  if (ev.type === 'assistant/message' && ev.data && ev.data.usage) lastUsage = ev.data.usage
  if (ev.type === 'session/title' && ev.data && ev.data.title) lastTitle = ev.data.title
  if (ev.type === 'request/context' && ev.data && ev.data.contextWindow) window = ev.data.contextWindow
}
console.log('最后一个 usage:', JSON.stringify(lastUsage))
console.log('标题:', lastTitle)
console.log('contextWindow:', window)
if (lastUsage) {
  const used = (lastUsage.inputTokens || 0) + (lastUsage.cacheReadTokens || 0) + (lastUsage.cacheWriteTokens || 0)
  console.log('上下文长度(input+cacheRead+cacheWrite):', used)
}
