/**
 * The activity log in plain words: who did what to whom. The stored entry
 * (adminAuditLogs) is never changed; this only reads it. An action with no
 * entry here is still shown, with its own name made readable.
 */

const words = (v) => String(v || '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
const lower = (v) => words(v).toLowerCase()

const ROLE = { learner: 'a learner', student: 'a learner', teacher: 'a teacher', admin: 'an admin', superAdmin: 'a super admin', parent: 'a parent' }
const role = (r) => ROLE[r] || (r ? lower(r) : 'someone with no role')

const SETTING = {
  supportEmail: 'the support email',
  maintenanceMode: 'maintenance mode',
  maintenanceMessage: 'the maintenance message',
  aiDailyBudgetUsd: 'the daily AI warning',
  aiMonthlyBudgetUsd: 'the 30-day AI warning',
  aiCostAlertsEnabled: 'AI cost alerts',
  androidLatestBuild: 'the Android version number',
  androidMinBuild: 'the oldest app version still allowed',
  androidApkUrl: 'the Google Play link',
  androidUpdateMessage: 'the Android update message',
  'featureFlags.universalDrafts': 'studio drafts',
  'featureFlags.booksForTeachers': 'books open to teachers',
  'featureFlags.puffForTeachers': 'Puff guides teachers',
  'featureFlags.puffAnswersForTeachers': 'Puff answers teachers’ questions',
}
const shown = (v) => {
  if (v === true) return 'on'
  if (v === false) return 'off'
  if (v === null || v === undefined || v === '') return 'empty'
  return typeof v === 'object' ? JSON.stringify(v) : `“${String(v).slice(0, 120)}”`
}
/** ["maintenance mode: off to on"] for a settings entry. */
function settingChanges(row) {
  return Object.keys({ ...row.before, ...row.after }).map((key) => (
    `${SETTING[key] || lower(key.split('.').pop())}: ${shown(row.before?.[key])} to ${shown(row.after?.[key])}`
  ))
}

const aiLimit = (side) => `$${Math.round((Number(side?.limitUsd) || 0) * 100) / 100}${side?.automatic ? ' (automatic)' : ''}`

const kwacha = (n) => (Number(n) > 0 ? `K${Number(n).toLocaleString('en-GB')}` : '')
// What an admin can give (src/engines/payment-engine/teacherGifts.js).
const PAPER = {
  lesson_plan: ['lesson plan', 'lesson plans'],
  scheme_of_work: ['scheme of work', 'schemes of work'],
  assessment: ['assessment paper', 'assessment papers'],
  sba_task: ['SBA task', 'SBA tasks'],
}
const papers = (tool, n) => `${Number(n) || 0} ${(PAPER[tool] || ['paper', 'papers'])[Number(n) === 1 ? 0 : 1]}`
const plan = (id) => (id ? `the ${lower(id)} plan` : 'a plan')

// Each `say(row, name)` finishes "Chola Helper …". `name` is the person it was
// done to; `about: 'self'` marks something people do to their own account.
const ACTIONS = {
  'user.role_change': { label: 'Role changed', say: (r, name) => `made ${name} ${role(r.after?.role)} (was ${role(r.before?.role)})` },
  'user.suspend': { label: 'Account suspended', say: (r, name) => `suspended ${name}` },
  'user.unsuspend': { label: 'Account restored', say: (r, name) => `restored ${name}'s account` },
  'user.delete': { label: 'Account deleted', say: (r, name) => `deleted ${name}'s account` },
  'admin.mfa_reset': { label: 'Admin sign-in code reset', say: (r, name) => `reset the second sign-in step for ${name}` },
  'payment.confirm': {
    label: 'Payment confirmed',
    say: (r, name) => {
      const money = kwacha(r.metadata?.amountReceivedZMW ?? r.metadata?.amountZMW)
      return `confirmed ${name}'s ${money ? `${money} ` : ''}payment for ${plan(r.metadata?.planId)}`
    },
  },
  'payment.reject': { label: 'Payment rejected', say: (r, name) => `rejected ${name}'s payment` },
  'payment.refund': {
    label: 'Payment refunded',
    say: (r, name) => {
      const ended = r.after?.accessEnded ? ' and ended the plan' : ''
      return `marked ${kwacha(r.metadata?.amountZMW) || 'a payment'} as given back to ${name}${ended}`
    },
  },
  'payment.grant': {
    label: 'Access given',
    say: (r, name) => {
      const days = Number(r.metadata?.durationDays)
      const how = r.after?.lifetime ? ' for good' : days > 0 ? ` for ${days} day${days === 1 ? '' : 's'}` : ''
      const money = r.metadata?.free === false ? kwacha(r.metadata?.amountZMW) : ''
      return `gave ${name} ${plan(r.metadata?.planId || r.after?.subscriptionPlan)}${how}${money ? `, paid ${money}` : r.metadata?.free ? ', free' : ''}`
    },
  },
  'gift.give': { label: 'Papers given', say: (r, name) => `gave ${name} ${papers(r.metadata?.tool, r.metadata?.count)} as a gift` },
  'payment.revoke': { label: 'Access removed', say: (r, name) => `removed ${name}'s paid access` },
  'trials.bulk_grant': {
    label: 'Trials given to a group',
    say: (r) => {
      const n = (Number(r.after?.created) || 0) + (Number(r.after?.extended) || 0)
      return `gave ${plan(r.metadata?.plan)} to ${n} account${n === 1 ? '' : 's'}${r.after?.failed ? `, ${r.after.failed} failed` : ''}`
    },
  },
  'ai.limit_change': {
    label: 'AI limit changed',
    say: (r) => `changed the monthly AI limit from ${aiLimit(r.before)} to ${aiLimit(r.after)}`,
  },
  learner_trial_activated: { label: 'Learner started a free trial', about: 'self', say: () => 'started a free trial' },
  existing_teacher_trial_activated: { label: 'Teacher started their free papers', about: 'self', say: () => 'started their free papers (or, before 27 December 2026, the 3-day trial)' },
  // Written by the draft agents until they were removed in 2026-12: old rows still read well.
  'agent.approve': { label: 'AI work approved', retired: true, say: () => 'approved a piece of AI work' },
  'agent.reject': { label: 'AI work rejected', retired: true, say: () => 'rejected a piece of AI work' },
  'settings.update': {
    label: 'Settings changed',
    say: (r) => {
      const changes = settingChanges(r)
      return changes.length ? `changed the settings (${changes.slice(0, 4).join('; ')}${changes.length > 4 ? '; and more' : ''})` : 'changed the settings'
    },
  },
}

/** [value, words] for the filter: only actions something really writes. */
export const AUDIT_FILTERS = Object.entries(ACTIONS).filter(([, a]) => !a.retired).map(([value, a]) => [value, a.label])

/** The account an entry is about, or null. */
export function auditPerson(row) {
  if (ACTIONS[row?.action]?.about === 'self') return null
  if (row?.targetType === 'user') return row.targetId || null
  if (row?.targetType === 'payment') return row.metadata?.userId || row.metadata?.payerUid || null
  return null
}

export function auditActor(row, names = {}) {
  if (row?.actorUid === 'system') return 'ZedExams itself'
  return names[row?.actorUid] || row?.actorEmail || 'Someone no longer here'
}

/** `{ who, did, person, name, link, reason }` for one entry. `names` is uid → name. */
export function auditParts(row, names = {}) {
  const person = auditPerson(row)
  const name = person ? names[person] || 'somebody' : 'somebody'
  const action = ACTIONS[row?.action]
  return {
    who: auditActor(row, names),
    did: action ? action.say(row, name) : `did: ${lower(String(row?.action || 'something').replace(/\./g, ' '))}`,
    person,
    name,
    link: person
      ? `/admin/users/${person}`
      : row?.targetType === 'agentJob' && row.targetId ? `/admin/agents/jobs/${row.targetId}` : '',
    reason: row?.metadata?.reason || '',
  }
}

/** One sentence, for a short list. */
export function auditLine(row, names) {
  const { who, did } = auditParts(row, names)
  return `${who} ${did}`
}
