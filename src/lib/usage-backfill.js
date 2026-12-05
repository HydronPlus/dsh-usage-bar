/**
 * 按需回填：扫描整个会话日志，累加所有 assistant/message 的 usage。
 *
 * 会话文件是 zstd 帧拼接的 JSONL；这里整份读入后复用 session-context 的
 * decodeFrames 逐帧解压。文件一般几 MB，超过 200MB 直接拒绝，避免把
 * host 线程和内存拖垮。
 */
import { readFile, stat } from 'node:fs/promises'
import { decodeFrames } from './session-context.js'

const MAX_BYTES = 200 * 1024 * 1024

function fail(code) {
  const error = new Error(code)
  error.code = code
  return error
}

function finite(value) {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : 0
}

/**
 * @param {string} file 会话日志绝对路径
 * @param {{onProgress?: (ratio:number)=>void}} [options]
 * @returns {Promise<{input:number, cacheRead:number, cacheWrite:number, output:number,
 *   requests:number, bytes:number, frames:number}>}
 */
export async function scanSessionUsage(file, options = {}) {
  if (!file) throw fail('NO_SESSION_LOG')
  let info
  try {
    info = await stat(file)
  } catch {
    throw fail('NO_SESSION_LOG')
  }
  if (!info.isFile()) throw fail('NO_SESSION_LOG')
  if (info.size > MAX_BYTES) throw fail('TOO_LARGE')

  let buffer
  try {
    buffer = await readFile(file)
  } catch {
    throw fail('READ_FAILED')
  }

  const totals = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, requests: 0 }
  const frames = decodeFrames(buffer)
  const totalBytes = buffer.length || 1
  let doneBytes = 0

  for (const frame of frames) {
    doneBytes += frame.bytes
    for (const line of frame.lines) {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        continue
      }
      if (!event || event.type !== 'assistant/message') continue
      const usage = event.data && event.data.usage
      if (!usage) continue
      totals.input += finite(usage.inputTokens)
      totals.cacheRead += finite(usage.cacheReadTokens)
      totals.cacheWrite += finite(usage.cacheWriteTokens)
      totals.output += finite(usage.outputTokens)
      totals.requests += 1
    }
    if (typeof options.onProgress === 'function') {
      options.onProgress(Math.min(doneBytes / totalBytes, 1))
    }
    await new Promise((resolve) => setImmediate(resolve))
  }

  if (typeof options.onProgress === 'function') options.onProgress(1)
  return { ...totals, bytes: buffer.length, frames: frames.length }
}

export { MAX_BYTES }
