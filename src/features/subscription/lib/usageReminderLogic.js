// usageReminderLogic — decides whether (and which) soft usage reminder to
// show BEFORE a teacher hits a limit, so the paywall never arrives as a
// surprise. Pure on purpose: the banner component supplies the
// live usage snapshot from useTeacherUsage plus the feature-label map, so
// this decision table tests without any Firebase or React.
//
// Rules (mirrors the paywall's own thresholds, but earlier):
//   - fires at >= 80% of an allowance and with MAX_LEFT or fewer left (80% of
//     Max's 200 would nag from the 160th on), or when exactly 1 is left: small
//     caps (e.g. the Free starter's 2 lesson plans) never reach 80% before the
//     final unit, and "1 left" is precisely the warning that matters. Only
//     after at least one has been used (a taster cap of 1 shouldn't warn
//     before the teacher has done anything). At the limit itself the
//     contextual paywall takes over, so the reminder stays quiet;
//   - it says what is left and when it starts again. A higher plan is named
//     only when it raises THAT limit (`upgrade`), so a Max teacher is told too
//     and sold nothing;
//   - a purchased top-up credit means they can already continue → quiet, and
//     so does a gifted paper, for its own studio;
//   - inside a studio, this tool's own allowance or the day's, whichever has
//     fewer left; the dashboard variant scans every metered feature and picks
//     the most exhausted one.
//
// The teacher's own allowance only. The site's AI money is the admin's
// (functions/monitoring/aiLimitAlert.js) and is never mentioned here.

import { capitalizeFirst } from '../../../engines/payment-engine/featureWords'
import { STARTER_NAME, upgradeTargetFor } from '../../../engines/payment-engine/teacherPlans'
import { formatResetClock } from '../../../utils/usageReset'

export const MAX_LEFT = 10
export const REMINDER_THRESHOLD = 0.8

/** The day the monthly count starts again: "1 January". The month is UTC's, as the meter's. */
function nextMonthDay(now) {
  const d = new Date(now)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

function nearlyUsed(used, cap) {
  if (cap <= 0 || used <= 0 || used >= cap) return false
  const left = cap - used
  return left === 1 || (used / cap >= REMINDER_THRESHOLD && left <= MAX_LEFT)
}

/**
 * @param {object} data   projection from useTeacherUsage:
 *   { plan, used: {feature: n}, caps: {feature: n}, daily, today, credits, total }
 * @param {object} opts
 * @param {string} [opts.feature]  restrict to one feature key (studio variant)
 * @param {object} [opts.labels]   feature key → human label map
 * @param {object} [opts.tools]    tool key → feature key (TOOL_TO_FEATURE)
 * @param {string[]} [opts.features] the features to scan when `feature` is not
 *   given (the tools that are still open); every metered one when left out
 * @param {number} [opts.now]
 * @returns {{scope, kind, used, cap, remaining, title, body, upgrade}|null}
 */
export function resolveUsageReminder(data, { feature = null, labels = {}, tools = {}, features = null, now = Date.now() } = {}) {
  if (!data) return null
  if (Number(data.credits || 0) > 0) return null

  function monthlyCandidate(f) {
    const cap = Number(data.caps?.[f] ?? 0)
    const used = Number(data.used?.[f] ?? 0)
    if (!nearlyUsed(used, cap) || Number(data.gifts?.[f] || 0) > 0) return null
    const remaining = cap - used
    const tool = Object.keys(tools).find((t) => tools[t] === f)
    const upgrade = Boolean(upgradeTargetFor(data.plan, tool, 'monthly'))
    return {
      scope: `monthly:${f}`,
      kind: 'monthly',
      used,
      cap,
      remaining,
      upgrade,
      // The Free starter is counted once, so nothing may promise a new month.
      title: `${capitalizeFirst(labels[f] || f)}: ${remaining} left ${data.total ? `in your ${STARTER_NAME}` : 'this month'}`,
      body: data.total
        ? 'After that, Teacher Pro gives you more every month.'
        : `You have used ${used} of ${cap}. The count starts again on ${nextMonthDay(now)}.${upgrade ? ' A higher plan gives you more each month.' : ''}`,
    }
  }

  function dailyCandidate() {
    const cap = Number(data.daily || 0)
    const used = Number(data.today || 0)
    if (!nearlyUsed(used, cap)) return null
    const remaining = cap - used
    const upgrade = Boolean(upgradeTargetFor(data.plan, null, 'daily'))
    return {
      scope: 'daily',
      kind: 'daily',
      used,
      cap,
      remaining,
      upgrade,
      title: `You can make ${remaining} more with AI today`,
      body: `You have made ${used} of ${cap}. The next day starts at ${formatResetClock(now)}.${upgrade ? ' A higher plan lets you make more each day.' : ''}`,
    }
  }

  // Studio variant: this tool. Dashboard variant: the most exhausted one.
  const monthly = feature
    ? monthlyCandidate(feature)
    : (features || Object.keys(data.caps || {}))
      .map(monthlyCandidate)
      .filter(Boolean)
      .sort((a, b) => b.used / b.cap - a.used / a.cap)[0] || null
  const daily = dailyCandidate()
  if (monthly && daily) return daily.remaining < monthly.remaining ? daily : monthly
  return monthly || daily
}
