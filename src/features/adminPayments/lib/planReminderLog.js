/**
 * Plan reminders — turns what the planEndingReminderEmails cron recorded on
 * each account into rows for the admin "Plan reminders" page.
 *
 * The cron (functions/notifications/planEndingEmails.js) writes, on the
 * account whose plan is ending:
 *   planEndingReminderLog.<key> = { status: 'sent'|'failed'|'skipped',
 *                                   to: 'self'|'parent', at, reason?, code? }
 *   planEndingReminderLastAt    = time of the latest entry (the page sorts by it)
 * where <key> is `<learner|teacher>_<YYYYMMDD plan end day>_<d3|d1|d0>`.
 *
 * Accounts reminded before the log existed only have
 * `planEndingRemindersSent.<key> = time`; those keys are shown as sent too.
 *
 * Pure: no Firebase import, so it is node-tested (planReminderLog.test.js).
 */

export const STEP_LABEL = Object.freeze({
  d3: '3 days before',
  d1: '1 day before',
  d0: 'Day it ends',
})

const KEY_RE = /^(learner|teacher)_(\d{4})(\d{2})(\d{2})_(d3|d1|d0)$/

export function parseReminderKey(key) {
  const m = KEY_RE.exec(String(key || ''))
  if (!m) return null
  return { audience: m[1], planEnds: `${m[2]}-${m[3]}-${m[4]}`, step: m[5] }
}

function toMs(value) {
  if (!value) return null
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.toDate === 'function') return value.toDate().getTime()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  if (value instanceof Date) return value.getTime()
  const n = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(n) ? n : null
}

export function personName(user) {
  const full = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim()
  return (user?.displayName || full || 'Unnamed account').trim()
}

export function resultLabel(row) {
  if (row.status === 'sent') return 'Sent'
  if (row.status === 'failed') return row.code && row.code !== 'error' ? `Failed (${row.code})` : 'Failed'
  if (row.reason === 'emails_off') return 'Not sent: emails turned off'
  if (row.reason === 'no_email') return 'Not sent: no email address'
  return 'Not sent'
}

/**
 * @param {Array<{id: string, data: object}>} users  account id + document data
 * @return {Array<object>} newest first
 */
export function flattenPlanReminderLog(users) {
  const rows = []
  for (const { id, data } of users || []) {
    if (!id || !data) continue
    const log = data.planEndingReminderLog && typeof data.planEndingReminderLog === 'object'
      ? data.planEndingReminderLog : {}
    const sentOnly = data.planEndingRemindersSent && typeof data.planEndingRemindersSent === 'object'
      ? data.planEndingRemindersSent : {}
    const keys = new Set([...Object.keys(log), ...Object.keys(sentOnly)])
    for (const key of keys) {
      const parsed = parseReminderKey(key)
      if (!parsed) continue
      const entry = log[key]
      const base = {
        id: `${id}:${key}`,
        uid: id,
        name: personName(data),
        ...parsed,
        stepLabel: STEP_LABEL[parsed.step],
      }
      if (entry && typeof entry === 'object') {
        rows.push({
          ...base,
          status: ['sent', 'failed', 'skipped'].includes(entry.status) ? entry.status : 'skipped',
          to: entry.to === 'parent' ? 'parent' : 'self',
          reason: entry.reason || null,
          code: entry.code || null,
          atMs: toMs(entry.at),
        })
      } else {
        rows.push({ ...base, status: 'sent', to: null, reason: null, code: null, atMs: toMs(sentOnly[key]) })
      }
    }
  }
  return rows.sort((a, b) => (b.atMs || 0) - (a.atMs || 0))
}

export function countByStatus(rows) {
  const counts = { all: 0, sent: 0, failed: 0, skipped: 0 }
  for (const r of rows || []) {
    counts.all += 1
    if (counts[r.status] != null) counts[r.status] += 1
  }
  return counts
}
