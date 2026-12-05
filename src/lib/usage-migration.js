/**
 * 旧对话回填判定。
 *
 * 自采只从插件首次运行后开始累加；插件安装前就存在的对话，自采里没有历史。
 * 只有在「自采是唯一来源、且该对话创建时间早于插件首次运行」时才提示回填，
 * 避免把 cost-meter 账本或 billion-context 已经提供的准确数字误标成「仅新增」。
 */
export function needsBackfill({ self, ledger, bili, sessionCreatedAt, startedAt }) {
  if (!self || self.historyApplied) return { needed: false }
  if (ledger || bili) return { needed: false }

  const created = Number(sessionCreatedAt)
  const started = Number(startedAt)
  if (!Number.isFinite(created) || created <= 0) return { needed: false }
  if (!Number.isFinite(started) || started <= 0) return { needed: false }
  if (created >= started) return { needed: false }

  return { needed: true, reason: 'legacy-session', startedAt: started, sessionCreatedAt: created }
}
