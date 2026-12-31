import { describe, it, expect } from 'vitest'
import { resolveUsageReminder as resolve, MAX_LEFT, REMINDER_THRESHOLD } from './usageReminderLogic'

const LABELS = { plans: 'lesson plans', worksheets: 'worksheets' }
const TOOLS = { lesson_plan: 'plans', worksheet: 'worksheets', flashcards: 'flashcards' }
// Midday on 31 December in Zambia.
const NOW = Date.UTC(2026, 11, 31, 10)
const resolveUsageReminder = (d, opts) => resolve(d, { tools: TOOLS, now: NOW, ...opts })

function data(overrides = {}) {
  return {
    plan: 'free',
    used: { plans: 0, worksheets: 0 },
    caps: { plans: 2, worksheets: 25 },
    daily: 2,
    today: 0,
    credits: 0,
    ...overrides,
  }
}

describe('resolveUsageReminder', () => {
  it('stays quiet well below the threshold', () => {
    expect(resolveUsageReminder(data(), { labels: LABELS })).toBeNull()
  })

  it('on the Free starter, says what is left in total and promises no new month', () => {
    const r = resolveUsageReminder(
      data({ plan: 'trial', total: true, daily: null, used: { plans: 1 }, caps: { plans: 2 } }),
      { labels: LABELS },
    )
    expect(r.title).toBe('Lesson plans: 1 left in your Free starter')
    expect(r.body).toBe('After that, Teacher Pro gives you more every month.')
  })

  it('fires at >=80% of a monthly allowance with the remaining count', () => {
    const r = resolveUsageReminder(
      data({ used: { plans: 0, worksheets: 20 }, caps: { plans: 2, worksheets: 25 }, daily: 10 }),
      { labels: LABELS },
    )
    expect(r).toMatchObject({ kind: 'monthly', scope: 'monthly:worksheets', remaining: 5 })
    expect(r.title).toBe('Worksheets: 5 left this month')
    expect(r.body).toBe('You have used 20 of 25. The count starts again on 1 January. A higher plan gives you more each month.')
  })

  it('uses the singular phrasing for exactly one left', () => {
    const r = resolveUsageReminder(
      data({ used: { plans: 1 }, caps: { plans: 2 }, daily: 10 }),
      { labels: LABELS },
    )
    expect(r.title).toBe('Lesson plans: 1 left this month')
  })

  it('goes quiet AT the limit — the contextual paywall takes over there', () => {
    expect(
      resolveUsageReminder(data({ used: { plans: 2 }, caps: { plans: 2 }, daily: 10 }), { labels: LABELS }),
    ).toBeNull()
  })

  it('falls back to the daily cap when no monthly allowance is near', () => {
    const r = resolveUsageReminder(data({ today: 8, daily: 10 }), { labels: LABELS })
    expect(r).toMatchObject({ kind: 'daily', remaining: 2 })
    const one = resolveUsageReminder(data({ today: 9, daily: 10 }), { labels: LABELS })
    expect(one.title).toBe('You can make 1 more with AI today')
    expect(one.body).toMatch(/^You have made 9 of 10\. The next day starts at \d\d:00\. A higher plan/)
  })

  it('studio variant checks only its own feature before the daily cap', () => {
    const r = resolveUsageReminder(
      data({ used: { plans: 0, worksheets: 20 }, caps: { plans: 2, worksheets: 25 }, daily: 10 }),
      { feature: 'plans', labels: LABELS },
    )
    expect(r).toBeNull() // plans is fine; worksheets is not this studio's concern
  })

  it('dashboard variant picks the most exhausted allowance when several qualify', () => {
    const r = resolveUsageReminder(
      // plans at 80% (4/5), worksheets at 96% (24/25) → worksheets wins.
      data({ used: { plans: 4, worksheets: 24 }, caps: { plans: 5, worksheets: 25 }, daily: 10 }),
      { labels: LABELS },
    )
    expect(r.scope).toBe('monthly:worksheets')
  })

  it('scans only the features it is given, so a removed tool never warns', () => {
    const r = resolveUsageReminder(
      { plan: 'free', used: { worksheets: 3, plans: 0 }, caps: { worksheets: 4, plans: 2 }, daily: 10, today: 0 },
      { features: ['plans'] },
    )
    expect(r).toBeNull()
  })

  it('tells a Max teacher too, late, and names no higher plan', () => {
    const max = (plans) => resolveUsageReminder(data({ plan: 'max', used: { plans }, caps: { plans: 200 }, daily: 30 }), { labels: LABELS })
    expect(max(180)).toBeNull() // 80% of 200, but 20 are left
    const r = max(200 - MAX_LEFT)
    expect(r).toMatchObject({ remaining: MAX_LEFT, upgrade: false })
    expect(r.body).toBe('You have used 190 of 200. The count starts again on 1 January.')
  })

  it('names a higher plan only when it raises that limit', () => {
    const pro = (used, caps) => resolveUsageReminder(data({ plan: 'pro', used, caps, daily: 10 }), { labels: LABELS })
    expect(pro({ plans: 35 }, { plans: 40 }).upgrade).toBe(true)
    expect(pro({ flashcards: 195 }, { flashcards: 200 }).upgrade).toBe(false) // Max has 200 too
  })

  it('in a studio, warns about whichever runs out first: this tool or the day', () => {
    const at = (today) => resolveUsageReminder(
      data({ plan: 'pro', used: { plans: 32 }, caps: { plans: 40 }, daily: 10, today }), { feature: 'plans', labels: LABELS })
    expect(at(9)).toMatchObject({ scope: 'daily', remaining: 1 })
    expect(at(2)).toMatchObject({ scope: 'monthly:plans', remaining: 8 })
  })

  it('never says a word about the site’s own AI money', () => {
    for (const plan of ['free', 'pro', 'max']) {
      const r = resolveUsageReminder(data({ plan, used: { plans: 39 }, caps: { plans: 40 }, daily: 10, today: 9 }), { labels: LABELS })
      expect(`${r.title} ${r.body}`).not.toMatch(/\$|budget|site|admin/i)
    }
  })

  it('is silent when a top-up credit is available', () => {
    expect(
      resolveUsageReminder(data({ credits: 1, used: { plans: 1 }, caps: { plans: 2 } }), { labels: LABELS }),
    ).toBeNull()
  })

  it('ignores features with no allowance on the plan (cap 0 → locked, not reminded)', () => {
    expect(
      resolveUsageReminder(data({ used: { worksheets: 0 }, caps: { worksheets: 0 }, daily: 10 }), { labels: LABELS }),
    ).toBeNull()
  })

  it('handles missing data safely', () => {
    expect(resolveUsageReminder(null)).toBeNull()
    expect(resolveUsageReminder({})).toBeNull()
  })

  it('threshold is 80%', () => {
    expect(REMINDER_THRESHOLD).toBe(0.8)
  })

  it('fires on "1 left" even when the ratio is under 80% (small caps)', () => {
    // Free plan: 2 lesson plans/month — 1 used is only 50% but IS the last
    // warning opportunity.
    const r = resolveUsageReminder(data({ used: { plans: 1 }, caps: { plans: 2 }, daily: 10 }), { labels: LABELS })
    expect(r).toMatchObject({ scope: 'monthly:plans', remaining: 1 })
  })

  it('never warns before anything has been used (taster caps of 1)', () => {
    expect(
      resolveUsageReminder(data({ used: { plans: 0 }, caps: { plans: 1 }, daily: 10 }), { labels: LABELS }),
    ).toBeNull()
    expect(resolveUsageReminder(data({ today: 0, daily: 1 }), { labels: LABELS })).toBeNull()
  })
})
