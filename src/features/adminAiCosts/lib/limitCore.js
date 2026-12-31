/**
 * Words and checks for the "Change the limit" box on /admin/ai-costs. Pure.
 *
 * The range and the "type it twice" rule come from the server with the limit
 * (functions/aiMonthlyLimitCore.js), which checks them again on saving.
 */

const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

/** 35 → "$35", 27.4 → "$27.40" */
export const usd = (n) => (Number.isInteger(Number(n)) ? whole : cents).format(Number(n) || 0)

/** What somebody typed, as whole dollars, or null. Never guesses at "35.50" or "1,00". */
export function typedUsd(text) {
  const digits = String(text ?? '').trim().replace(/^\$\s*/, '')
  return /^\d{1,7}$/.test(digits) ? Number(digits) : null
}

/** Why this cannot be saved, in words, or ''. */
export function typedProblem(text, limit) {
  if (!String(text ?? '').trim()) return 'Type the new limit first.'
  const n = typedUsd(text)
  if (n === null) return 'Use a whole number of US dollars, like 35.'
  if (n < limit.minUsd) return `The lowest limit is ${usd(limit.minUsd)}.`
  if (n > limit.maxUsd) return `The highest limit is ${usd(limit.maxUsd)}. Check for an extra zero.`
  if (n === limit.setUsd) return `The limit is already ${usd(n)}.`
  return ''
}

export const isBigJump = (nowUsd, nextUsd, limit) => nowUsd > 0 && nextUsd > nowUsd * limit.bigJump

/** "2026-12" → "1 January, 02:00": the month starts at 00:00 UTC, 02:00 in Lusaka. */
export function nextStart(month) {
  const [y, m] = String(month || '').split('-').map(Number)
  if (!y || !m) return 'the 1st, 02:00'
  return `1 ${new Date(Date.UTC(y, m, 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })}, 02:00`
}

/** 31 December 2026, 08:12, in Lusaka. */
export function setWhen(ms) {
  if (!ms) return ''
  const opts = { timeZone: 'Africa/Lusaka' }
  const d = new Date(ms)
  const day = d.toLocaleDateString('en-GB', { ...opts, day: 'numeric', month: 'long', year: 'numeric' })
  const time = d.toLocaleTimeString('en-GB', { ...opts, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${day}, ${time}`
}

/** The automatic rule in one line. */
export function automaticWords(limit) {
  const share = Math.round((limit.automaticShare || 0) * 100)
  return `${usd(limit.automaticUsd)} now${share ? `, and more once ${share}% of what people pay in the month is above that` : ''}`
}

/**
 * The question before a change. `next` is the typed number, or null for the
 * automatic limit. Returns { title, confirm, lines }.
 */
export function changeQuestion({ next, limit, budget, month }) {
  const now = budget.budgetUsd || 0
  const to = next ?? limit.automaticUsd
  const spent = budget.monthCostUsd || 0
  const lines = []
  if (next === null) {
    lines.push(`The automatic limit is ${automaticWords(limit)}. Your own limit of ${usd(limit.setUsd)} is taken off.`)
  } else {
    lines.push(`The limit now is ${usd(now)}. With ${usd(to)}, the AI can cost up to ${usd(to)} in real money every month, until you change it.`)
    if (!limit.setUsd) lines.push('It stops following what you earn.')
  }
  if (to <= spent) {
    lines.push(`${usd(spent)} is already spent this month, so AI stops for everybody until ${nextStart(month)}.`)
  } else if (budget.overBudget) {
    lines.push('AI starts again for everybody within about a minute.')
  }
  const move = to > now ? 'Raise the limit to' : to < now ? 'Lower the limit to' : 'Keep the limit at'
  return {
    title: next === null ? 'Go back to the automatic limit?' : `${move} ${usd(to)}?`,
    confirm: next === null ? 'Go back to automatic' : `Set it to ${usd(to)}`,
    lines,
  }
}
