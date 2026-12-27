import { describe, it, expect } from 'vitest'
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import { resolveUpgradeScenario, UPGRADE_REASONS } from './upgradeScenarios'

// The copy map behind the compact contextual upgrade pop-up. Pure module —
// no mocks needed. The price assertions read the canonical PLANS catalogue so
// a price change there can never silently drift from the pop-up copy.

describe('resolveUpgradeScenario — completeness', () => {
  for (const reason of UPGRADE_REASONS) {
    it(`resolves a complete scenario for "${reason}"`, () => {
      const s = resolveUpgradeScenario(reason, { feature: 'worksheets', tool: 'worksheet' })
      expect(s).toBeTruthy()
      expect(s.heading).toBeTruthy()
      expect(s.description).toBeTruthy()
      expect(s.primaryLabel).toBeTruthy()
      expect(s.dismissLabel).toBe('Not now')
      expect(s.planSummary.name).toBeTruthy()
      expect(s.planIds.length).toBeGreaterThan(0)
      expect(s.planIds).toContain(s.defaultPlanId)
      // Compact modal contract: never more than three benefits.
      expect(s.benefits.length).toBeLessThanOrEqual(3)
    })
  }

  it('returns null for reasons this pop-up does not handle', () => {
    expect(resolveUpgradeScenario('quiz-preview-limit', {})).toBeNull()
    expect(resolveUpgradeScenario('not-a-real-scenario', {})).toBeNull()
    expect(resolveUpgradeScenario(undefined, {})).toBeNull()
  })

  it('survives an empty ctx without leaking "undefined" into copy', () => {
    for (const reason of UPGRADE_REASONS) {
      const s = resolveUpgradeScenario(reason, {})
      expect(s.heading).not.toMatch(/undefined/)
      expect(s.description).not.toMatch(/undefined/)
    }
  })
})

describe('resolveUpgradeScenario — contextual copy', () => {
  it('a locked studio is named with its capitals, and says what Free can still do', () => {
    const wf = resolveUpgradeScenario('feature-locked', { feature: 'Weekly forecasts', tool: 'weekly_forecast' })
    expect(wf.heading).toBe('Unlock weekly forecasts')
    expect(wf.description).toMatch(/On the Free plan you can open everything you already made/)
    expect(resolveUpgradeScenario('feature-locked', { feature: 'SBA tasks', tool: 'sba_task' }).heading).toBe('Unlock SBA tasks')
  })

  it('says it is one payment on the web, and never "generation" in any pop-up', () => {
    for (const reason of UPGRADE_REASONS) {
      const s = resolveUpgradeScenario(reason, { feature: 'Schemes of work' })
      expect(s.footerNote).toBe('One payment. It does not renew by itself.')
      expect(JSON.stringify(s)).not.toMatch(/generation"|generations|generation /i)
    }
  })

  it('ai-locked names Capture class list for the class list', () => {
    const s = resolveUpgradeScenario('ai-locked', { tool: 'class_list' })
    expect(s.heading).toBe('Capture class list comes with Pro')
    expect(s.planTarget).toBe('pro')
  })

  it('ai-locked sells Pro and says typing still works', () => {
    const s = resolveUpgradeScenario('ai-locked', { feature: 'Zed AI questions', tool: 'assessment' })
    expect(s.heading).toBe('Zed AI questions come with Pro')
    expect(s.description).toMatch(/type your own questions/)
    expect(s.planTarget).toBe('pro')
  })

  it('download-locked sells Pro and says the work is saved', () => {
    const s = resolveUpgradeScenario('download-locked', { feature: 'Downloads', tool: 'worksheet' })
    expect(s.heading).toBe('Downloads come with Pro')
    expect(s.description).toMatch(/work is saved/i)
    expect(s.planTarget).toBe('pro')
  })

  it('names the blocked feature in the heading', () => {
    const s = resolveUpgradeScenario('monthly-limit', { feature: 'lesson plans' })
    expect(s.heading).toContain('lesson plans')
  })

  it('uses studio-specific description when the tool is known', () => {
    const s = resolveUpgradeScenario('monthly-limit', { feature: 'lesson plans', tool: 'lesson_plan' })
    expect(s.description).toMatch(/lesson plans, tests/)
    expect(s.description).toMatch(/saved work is safe/i)
  })

  it('adds the reset note when resetDays is provided', () => {
    const s = resolveUpgradeScenario('monthly-limit', { feature: 'worksheets', resetDays: 9 })
    expect(s.note).toBe('Your allowance resets in 9 days.')
    expect(resolveUpgradeScenario('monthly-limit', { feature: 'worksheets' }).note).toBeNull()
  })

  it('routes max-feature to the Max plans and everything else to Pro', () => {
    const max = resolveUpgradeScenario('max-feature', { feature: 'Test papers' })
    expect(max.planTarget).toBe('max')
    expect(max.defaultPlanId).toBe('max_monthly')
    for (const reason of ['feature-locked', 'monthly-limit', 'daily-cap']) {
      const s = resolveUpgradeScenario(reason, { feature: 'worksheets' })
      expect(s.planTarget).toBe('pro')
      expect(s.defaultPlanId).toBe('pro_monthly')
    }
  })

  it('offers the K25 top-up on limit scenarios but not on locked studios', () => {
    expect(resolveUpgradeScenario('monthly-limit', {}).secondary?.action).toBe('topup')
    expect(resolveUpgradeScenario('daily-cap', {}).secondary?.action).toBe('topup')
    expect(resolveUpgradeScenario('max-feature', {}).secondary?.action).toBe('topup')
    expect(resolveUpgradeScenario('feature-locked', {}).secondary).toBeNull()
  })
})

describe('resolveUpgradeScenario — prices come from the PLANS catalogue', () => {
  it('derives the Pro price for the primary CTA and plan summary', () => {
    const s = resolveUpgradeScenario('monthly-limit', { feature: 'worksheets' })
    expect(s.primaryLabel).toBe(`Upgrade to Pro · K${PLANS.pro_monthly.priceZMW}/mo`)
    expect(s.planSummary.priceLabel).toBe(`K${PLANS.pro_monthly.priceZMW}/month`)
  })

  it('derives the Max price for the Max upsell', () => {
    const s = resolveUpgradeScenario('max-feature', { feature: 'Exam papers' })
    expect(s.primaryLabel).toBe(`Upgrade to Max · K${PLANS.max_monthly.priceZMW}/mo`)
    expect(s.planSummary.priceLabel).toBe(`K${PLANS.max_monthly.priceZMW}/month`)
  })
})

describe('resolveUpgradeScenario — native (Google Play) rules', () => {
  it('strips ZMW price literals and the Lenco top-up on native', () => {
    for (const reason of UPGRADE_REASONS) {
      const s = resolveUpgradeScenario(reason, { feature: 'worksheets' }, { native: true })
      expect(s.primaryLabel).not.toMatch(/K\d/)
      expect(s.planSummary.priceLabel).toBeNull()
      expect(s.secondary).toBeNull()
      expect(s.footerNote).toMatch(/Play Store/)
    }
  })

  it('keeps ZMW prices and the top-up on web', () => {
    const s = resolveUpgradeScenario('daily-cap', {}, { native: false })
    expect(s.primaryLabel).toMatch(/K\d/)
    expect(s.secondary?.label).toMatch(/K25/)
    expect(s.footerNote).not.toMatch(/Play Store/)
  })
})

// The limit pop-up names the limit, the use and the reset, and suggests a
// plan only when that plan raises the limit that was hit (2026-12: a Pro
// teacher read "Upgrade to Pro" on a schemes cap and took it for a failed
// payment).
describe('resolveUpgradeScenario — limit facts from the gate', () => {
  const proSchemes = {
    feature: 'schemes of work', tool: 'scheme_of_work', plan: 'pro', planLabel: 'Pro',
    kind: 'monthly', used: 6, limit: 6, upgradeTo: 'max', upgradeLimit: 200, resetDays: 18,
  }

  it('names the limit and the use for a Pro teacher, and suggests Max — never Pro', () => {
    const s = resolveUpgradeScenario('monthly-limit', proSchemes)
    expect(s.heading).toBe("You've used 6 of your 6 schemes of work this month")
    expect(s.description).toMatch(/Your Pro plan allows 6 schemes of work a month/)
    expect(s.description).toMatch(/The Max plan allows 200 a month/)
    expect(s.note).toMatch(/starts again on 1 /)
    expect(s.planTarget).toBe('max')
    expect(s.primaryLabel).toMatch(/^Upgrade to Max/)
  })

  it('offers no upgrade when no higher plan raises the limit', () => {
    const s = resolveUpgradeScenario('monthly-limit', {
      ...proSchemes, plan: 'max', planLabel: 'Max', used: 200, limit: 200, upgradeTo: null, upgradeLimit: null,
    })
    expect(s.primaryLabel).toBeNull()
    expect(s.planSummary).toBeNull()
    expect(s.benefits).toEqual([])
    expect(s.dismissLabel).toBe('OK')
    expect(s.description).not.toMatch(/Upgrade/)
  })

  it('daily cap: says how many a day, how many used, and when it starts again', () => {
    const resetsAt = Date.UTC(2026, 11, 15, 0, 0)
    const s = resolveUpgradeScenario('daily-cap', {
      feature: 'worksheets', tool: 'worksheet', plan: 'pro', planLabel: 'Pro',
      kind: 'daily', used: 10, limit: 10, upgradeTo: 'max', upgradeLimit: 30, resetsAt,
    })
    expect(s.heading).toBe("You've made 10 of 10 with AI today")
    expect(s.description).toMatch(/Your Pro plan lets you make 10 things with AI a day, across all studios/)
    expect(s.description).toMatch(/The Max plan lets you make 30 a day/)
    expect(s.note).toMatch(/^The next day starts at \d\d:\d\d\.$/)
    expect(s.planTarget).toBe('max')
  })

  it('a Free teacher at a cap is pointed at Pro', () => {
    const s = resolveUpgradeScenario('daily-cap', {
      feature: 'worksheets', tool: 'worksheet', plan: 'free', planLabel: 'Free',
      kind: 'daily', used: 2, limit: 2, upgradeTo: 'pro', upgradeLimit: 10, resetsAt: Date.now(),
    })
    expect(s.planTarget).toBe('pro')
    expect(s.description).toMatch(/The Pro plan lets you make 10 a day/)
  })

  it('the Free starter: says which papers are made, never a month, and what Pro gives', () => {
    const ctx = {
      feature: 'assessment papers', tool: 'assessment', plan: 'trial', planLabel: 'Free starter', total: true,
      kind: 'monthly', used: 1, limit: 1, upgradeTo: 'pro', upgradeLimit: 3,
    }
    const s = resolveUpgradeScenario('monthly-limit', ctx)
    expect(s.heading).toBe("You've made the 1 test paper in your Free starter")
    expect(s.description).toBe('Your saved work is safe. Teacher Pro gives you 3 assessment papers a month, for K59 a month.')
    expect(s.note).toMatch(/7 days after your last free paper/)
    expect(s.tag).not.toMatch(/month/i)
    expect(s.secondary?.action).toBe('topup')
  })

  it('offers the free papers, not a price, to a teacher who can still take them', () => {
    const ctx = { feature: 'Lesson plans', tool: 'lesson_plan', plan: 'free', used: 0, limit: 0, starterOffered: true }
    const s = resolveUpgradeScenario('feature-locked', ctx)
    expect(s).toMatchObject({ primaryAction: 'starter', primaryLabel: 'Start free', planSummary: null, secondary: null })
    expect(s.benefits).toEqual(['2 lesson plans', '1 scheme of work', '1 test paper'])
    expect(JSON.stringify(s)).not.toMatch(/K\d/)
    // Not for a studio the free papers do not include, nor once they are used.
    expect(resolveUpgradeScenario('feature-locked', { ...ctx, tool: 'sba_task' }).planTarget).toBe('pro')
    const used = resolveUpgradeScenario('feature-locked', { ...ctx, starterOffered: false })
    expect(used.planTarget).toBe('pro')
    expect(used.secondary?.action).toBe('topup')
  })

  it('a download the Free starter does not include says which ones it does', () => {
    const s = resolveUpgradeScenario('download-locked', { feature: 'Downloads', tool: 'register', starter: true })
    expect(s.description).toMatch(/lesson plans, schemes of work and test papers/)
  })

  it('a trial teacher at a limit hears what the trial included and what Pro gives, with the price', () => {
    const ctx = {
      feature: 'schemes of work', tool: 'scheme_of_work', plan: 'trial', planLabel: 'Trial',
      kind: 'monthly', used: 1, limit: 1, upgradeTo: 'pro', upgradeLimit: 6,
    }
    const s = resolveUpgradeScenario('monthly-limit', ctx)
    expect(s.heading).toBe("You've used your trial's 1 schemes of work")
    expect(s.description).toBe('Your free trial includes 1 schemes of work. Your saved work is safe. Teacher Pro gives you 6 schemes of work a month, for K59 a month.')
    expect(s.planTarget).toBe('pro')
    expect(s.primaryLabel).toMatch(/^Upgrade to Pro/)
    const n = resolveUpgradeScenario('monthly-limit', ctx, { native: true })
    expect(n.description).not.toMatch(/K\d/)
  })

  it('native: the no-upgrade pop-up drops the K25 one-off too', () => {
    const s = resolveUpgradeScenario('monthly-limit', {
      ...proSchemes, plan: 'max', upgradeTo: null,
    }, { native: true })
    expect(s.secondary).toBeNull()
    expect(s.primaryLabel).toBeNull()
  })
})

