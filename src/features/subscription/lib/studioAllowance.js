// studioAllowance — what the always-on allowance line above each generator
// studio says: the plan, what was made with AI today against the daily cap, and this
// studio's monthly allowance (or, on the Free starter, how many of its papers
// are made: it has no day and no month). Pure (the component supplies the live usage
// projection from useTeacherUsage and the reset clock), so the wording tests
// without Firebase or React.
//
// Why it exists: a teacher used to learn a limit only at the moment it
// stopped them, and the stop read like a payment problem. Showing the numbers
// before they press Generate turns the limit into something they can see
// coming.

/**
 * @param {object|null} data  projection from useTeacherUsage:
 *   { plan, planLabel, used: {feature: n}, caps: {feature: n}, daily, today, credits, total }
 * @param {object} opts
 * @param {string} opts.feature     feature key for this studio (TOOL_TO_FEATURE)
 * @param {string} [opts.label]     human plural label ("schemes of work")
 * @param {string} [opts.resetClock] daily reset as local clock text ("02:00")
 * @returns {null | {
 *   planLabel: string,
 *   today: number, daily: number, dailyFull: boolean, dailyText: string|null,
 *   monthUsed: number, monthCap: number|null, monthFull: boolean, monthText: string,
 *   credits: number, creditText: string|null, giftText: string|null,
 * }}
 */
export function describeStudioAllowance(data, { feature, label, resetClock } = {}) {
  if (!data || !feature) return null
  // Super admins are never metered (useTeacherUsage projects them as 'Admin').
  if (data.planLabel === 'Admin') return null
  const cap = Number(data.caps?.[feature] ?? 0)
  const credits = Math.max(0, Number(data.credits || 0))
  const creditText = credits > 0
    ? `${credits} extra document${credits === 1 ? '' : 's'} ready`
    : null
  const gifts = Math.max(0, Number(data.gifts?.[feature] || 0))
  const giftText = gifts > 0 ? `${gifts} gifted and ready` : null
  // The plan makes nothing with AI here. The Free studios stay open for the
  // work already in them, so say it before the teacher presses Generate.
  if (cap <= 0) {
    if (data.plan !== 'free' && !gifts) return null
    return {
      planLabel: planName(data),
      today: 0,
      daily: 0,
      dailyFull: false,
      dailyText: null,
      monthUsed: 0,
      monthCap: null,
      monthFull: false,
      monthText: gifts > 0
        ? capitalize(label || feature)
        : `Making new ${label || feature} with AI needs a plan. Everything you made stays open.`,
      credits,
      creditText,
      giftText,
    }
  }

  const today = Number(data.today || 0)
  const daily = Number(data.daily || 0)
  const monthUsed = Number(data.used?.[feature] || 0)
  // Max shows "N used" (no cap), matching the dashboard UsageMeter.
  const showsCap = data.plan !== 'max'
  const name = label || feature

  const dailyText = data.daily == null
    ? null
    : `Made with AI today: ${today} of ${daily}` +
      (resetClock ? ` (the next day starts at ${resetClock})` : '')
  const span = data.total ? '' : ' this month'
  const monthText = showsCap
    ? `${capitalize(name)}${span}: ${monthUsed > cap ? `${monthUsed}, limit ${cap}` : `${monthUsed} of ${cap}`}`
    : `${capitalize(name)} this month: ${monthUsed} used`

  return {
    planLabel: planName(data),
    today,
    daily,
    dailyFull: daily > 0 && today >= daily,
    dailyText,
    monthUsed,
    monthCap: showsCap ? cap : null,
    monthFull: showsCap && monthUsed >= cap,
    monthText,
    credits,
    creditText,
    giftText,
  }
}

// "Pro plan", but "Free starter": that one is not a plan.
function planName(data) {
  const label = data.planLabel || 'Free'
  return data.total ? label : `${label} plan`
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}
