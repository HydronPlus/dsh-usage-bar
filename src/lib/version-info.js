/**
 * 版本号与发布档位（A/B/R）。
 *
 * 档位优先读 package.json 的 `dsh.grade`（用户明确指定档位时写入）；
 * 未标记时按 `C:\Agents Workspace\Shared\Standards\Versioning.md` 的命名规则推断，
 * 推断结果由界面标记「（推断）」，不要当成确定事实。
 *
 * 规则要点（Versioning.md 第 41-51、158-162 行）：
 *   - 前缀 A/B/R 不进 semver，package.json 的 version 只写 X.Y.Z
 *   - A 内测从 0.0.1 起递增 Z；A→B 固定 B-vX.Y.0；B→R 固定 R-vX.Y.0
 *   - 大改 A-vX.Y.Z → B-v(X+1).0.0
 */
export const GRADE_NAMES = { A: '内测版', B: '公测版', R: '正式版' }

/**
 * 解析 package.json 得到版本与档位。
 * @param {object} pkg package.json 内容
 * @returns {{ version: string, grade: 'A'|'B'|'R'|null, gradeName: string, declared: boolean }}
 */
export function resolveVersionInfo(pkg) {
  const version = String(pkg?.version || '')
  const raw = pkg?.dsh?.grade
  const explicit = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
  if (explicit === 'A' || explicit === 'B' || explicit === 'R') {
    return { version, grade: explicit, gradeName: GRADE_NAMES[explicit], declared: true }
  }
  const matched = /^(\d+)\.(\d+)\.(\d+)/.exec(version)
  if (!matched) return { version, grade: null, gradeName: '', declared: false }
  const major = Number(matched[1])
  const minor = Number(matched[2])
  const patch = Number(matched[3])
  let grade
  if (major >= 1) grade = 'R'
  else if (major === 0 && patch === 0 && minor >= 1) grade = 'B'
  else grade = 'A'
  return { version, grade, gradeName: GRADE_NAMES[grade], declared: false }
}
