/**
 * 一次性探测脚本：读 session.v4.jsonl.zstd，找出最后一次请求的 usage。
 *
 * 目的：验证能否从会话文件里拿到「上下文长度」，这样左侧栏着色就不只
 * 依赖 billion-context 那 26 条内存记录。
 *
 * 用法：node scripts/probe-session-file.mjs <会话文件路径>
 */
import { readFileSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

const path = process.argv[2]
if (!path) {
  console.error('用法：node scripts/probe-session-file.mjs <session.v4.jsonl.zstd>')
  process.exit(1)
}

const buf = readFileSync(path)
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

const offsets = []
let at = buf.indexOf(MAGIC)
while (at >= 0) {
  offsets.push(at)
  at = buf.indexOf(MAGIC, at + 4)
}

console.log('文件大小:', buf.length, '字节')
console.log('疑似 zstd 帧数:', offsets.length)

const lines = []
let failed = 0
for (let i = 0; i < offsets.length; i += 1) {
  try {
    const out = zstdDecompressSync(buf.subarray(offsets[i]))
    const text = out.toString('utf8')
    for (const line of text.split('\n')) {
      if (line.trim()) lines.push(line)
    }
  } catch {
    failed += 1
  }
}

console.log('解压帧失败:', failed)
console.log('总行数:', lines.length)

let usageLines = 0
const samples = []
for (const line of lines) {
  if (line.indexOf('usage') < 0) continue
  usageLines += 1
  if (samples.length < 2) samples.push(line)
}
console.log('含 usage 的行数:', usageLines)

for (const s of samples) {
  console.log('--- 样例（前 1200 字）---')
  console.log(s.slice(0, 1200))
}

if (lines.length > 0) {
  console.log('--- 最后一行（前 800 字）---')
  console.log(lines[lines.length - 1].slice(0, 800))
}
