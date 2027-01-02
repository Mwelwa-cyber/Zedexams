import { describe, it, expect } from 'vitest'
import { PLAN_LIMITS } from '../../../engines/payment-engine/teacherPlans'
import { formatKwacha, paymentRows, planLine, teacherPlanSummary, totalPaidZMW, usagePeriod, usageRows } from './userRecordCore'

const at = (iso) => ({ toMillis: () => Date.parse(iso) })

describe('paymentRows', () => {
  const byUser = [
    { id: 'p1', userId: 'u', planName: 'Pro monthly', amountZMW: 150, provider: 'lenco', status: 'confirmed', createdAt: at('2026-11-01T08:00:00Z'), confirmedAt: at('2026-11-01T08:05:00Z') },
    { id: 'p2', userId: 'u', planName: 'Pro monthly', amountZMW: 150, provider: 'lenco', status: 'failed', createdAt: at('2026-12-01T08:00:00Z') },
    { id: 'p3', userId: 'u', planName: 'Learner term', amountZMW: 60, provider: 'lenco', status: 'confirmed', beneficiaryUid: 'kid', beneficiaryName: 'Chanda', createdAt: at('2026-10-01T08:00:00Z') },
  ]
  it('lists newest first with readable labels, and names who it was for', () => {
    const rows = paymentRows(byUser, [], 'u')
    expect(rows.map((r) => r.id)).toEqual(['p2', 'p1', 'p3'])
    expect(rows[0]).toMatchObject({ statusLabel: 'Failed', paid: false, provider: 'Mobile money / card', amount: 150 })
    expect(rows[1].at).toBe(Date.parse('2026-11-01T08:05:00Z'))
    expect(rows[2].note).toBe('For Chanda')
  })
  it('shows a parent\'s payment on the learner, once', () => {
    const forKid = [{ ...byUser[2], displayName: 'Mrs Banda' }]
    const rows = paymentRows([], [...forKid, ...forKid], 'kid')
    expect(rows).toHaveLength(1)
    expect(rows[0].note).toBe('Paid by Mrs Banda')
  })
  it('counts what arrived, and says free access and hand-made payments apart', () => {
    const grant = (over) => ({ userId: 'u', planName: 'Monthly', provider: 'manual_grant', status: 'confirmed', ...over })
    const rows = paymentRows([
      grant({ id: 'free', source: 'admin_grant', amountZMW: 0, createdAt: at('2026-12-04T08:00:00Z') }),
      grant({ id: 'cash', source: 'paid_outside', amountZMW: 45, createdAt: at('2026-12-03T08:00:00Z') }),
      grant({ id: 'old', amountZMW: 50, createdAt: at('2026-12-02T08:00:00Z') }),
      { id: 'less', userId: 'u', provider: 'lenco', status: 'confirmed', amountZMW: 50, amountReceivedZMW: 30, createdAt: at('2026-12-01T08:00:00Z') },
    ], [], 'u')
    expect(rows.map((r) => r.provider)).toEqual(['Free access', 'Paid outside the site', 'Granted by admin', 'Mobile money / card'])
    expect(totalPaidZMW(rows)).toBe(125)
  })
  it('takes money given back off the total, and says so on the row', () => {
    const pay = (over) => ({ userId: 'u', provider: 'lenco', status: 'confirmed', amountZMW: 50, createdAt: at('2026-12-01T08:00:00Z'), ...over })
    const rows = paymentRows([
      pay({ id: 'all', refund: { amountZMW: 50 } }), pay({ id: 'some', refund: { amountZMW: 20 } }), pay({ id: 'none' }),
    ], [], 'u')
    const by = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect([by.all.statusLabel, by.some.statusLabel, by.none.statusLabel]).toEqual(['Refunded', 'Part refunded', 'Paid'])
    expect(by.some.amount).toBe(50)
    expect(totalPaidZMW(rows)).toBe(80)
  })
  it('totals only paid kwacha', () => {
    expect(totalPaidZMW(paymentRows(byUser, [], 'u'))).toBe(210)
    expect(totalPaidZMW([{ paid: true, currency: 'USD', amount: 5 }])).toBe(0)
    expect(formatKwacha(1500)).toBe('K1,500')
    expect(formatKwacha(null)).toBe('—')
  })
})

describe('usage', () => {
  it('uses the same UTC month id the server writes', () => {
    expect(usagePeriod(new Date('2026-12-31T23:30:00Z'))).toBe('202612')
  })
  it('lists tools used or allowed, with the plan cap', () => {
    const rows = usageRows(
      { counters: { lesson_plan: 3, flashcards: 1 } },
      { lesson_plan: 40, scheme_of_work: 6, flashcards: 0, sba_task: 0 },
      { lesson_plan: 'plans', scheme_of_work: 'schemes', flashcards: 'flashcards', sba_task: 'sba' },
      { plans: 'lesson plans', schemes: 'schemes of work', flashcards: 'flashcards' },
    )
    expect(rows).toEqual([
      { tool: 'lesson_plan', label: 'lesson plans', used: 3, cap: 40 },
      { tool: 'scheme_of_work', label: 'schemes of work', used: 0, cap: 6 },
      { tool: 'flashcards', label: 'flashcards', used: 1, cap: 0 },
    ])
    expect(usageRows(null, {}, {}, {})).toEqual([])
  })
  it('leaves out a studio teachers can no longer open, unless it was used', () => {
    // Every tool the meter counts (TOOL_TO_FEATURE), against the real plans.
    const tools = ['lesson_plan', 'worksheet', 'flashcards', 'notes', 'homework', 'rubric', 'scheme_of_work', 'assessment', 'exam_paper', 'sba_task']
    const asIs = Object.fromEntries(tools.map((tool) => [tool, tool]))
    for (const plan of ['pro', 'max']) {
      const rows = usageRows({ counters: { scheme_of_work: 3 } }, PLAN_LIMITS[plan], asIs, asIs)
      expect(rows.map((r) => r.tool)).toEqual(['lesson_plan', 'scheme_of_work', 'assessment', 'sba_task'])
      expect(rows.map((r) => r.cap)).toEqual(rows.map((r) => PLAN_LIMITS[plan][r.tool]))
    }
    // Real use stays on the record, with no allowance beside it.
    expect(usageRows({ counters: { homework: 2 } }, PLAN_LIMITS.pro, { homework: 'homework' }, { homework: 'homework' }))
      .toEqual([{ tool: 'homework', label: 'homework', used: 2, cap: 0 }])
  })
})

describe('teacherPlanSummary', () => {
  // A Firestore Timestamp has both toDate and toMillis.
  const at = (iso) => ({ toDate: () => new Date(iso), toMillis: () => Date.parse(iso) })
  const now = new Date('2026-12-14T19:00:00Z')
  const ends = Date.parse('2026-12-16T09:05:00Z')
  it('shows an active trial with its end, even though subscriptionPlan says free', () => {
    const p = { role: 'teacher', subscriptionPlan: 'free', teacherPlan: 'trial', teacherTrialEndsAt: at('2026-12-16T09:05:00Z') }
    expect(teacherPlanSummary(p, now)).toEqual({ plan: 'trial', label: 'Trial', endsAtMs: ends, ended: false })
  })
  it('shows the Free starter: no end while papers are left, then its download date', () => {
    const p = { role: 'teacher', teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null }
    expect(teacherPlanSummary(p, now)).toEqual({ plan: 'trial', label: 'Free starter', endsAtMs: null, ended: false })
    expect(usagePeriod(now, p)).toBe('starter')
    expect(usagePeriod(now, { role: 'teacher' })).toBe('202612')
    const done = { ...p, teacherTrialEndsAt: at('2026-12-16T09:05:00Z') }
    expect(teacherPlanSummary(done, new Date('2026-12-20T00:00:00Z'))).toMatchObject({ plan: 'free', label: 'Free (Free starter ended)', ended: true })
    expect(planLine(p)).toEqual({ text: 'Free starter', paid: false })
  })
  it('says when a trial has ended', () => {
    const p = { role: 'teacher', teacherPlan: 'trial', teacherTrialEndsAt: at('2026-12-16T09:05:00Z') }
    expect(teacherPlanSummary(p, new Date('2026-12-20T00:00:00Z'))).toMatchObject({ plan: 'free', label: 'Free (trial ended)', ended: true })
  })
  it('shows a paid plan and a lapsed one', () => {
    const pro = { role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: at('2027-01-07T00:00:00Z') }
    expect(teacherPlanSummary(pro, now)).toMatchObject({ plan: 'pro', label: 'Pro', ended: false })
    const lapsed = { role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: at('2026-10-07T00:00:00Z') }
    expect(teacherPlanSummary(lapsed, now)).toMatchObject({ plan: 'free', label: 'Free (Pro ended)', ended: true })
  })
  it('is plain Free with no plan on the profile', () => {
    expect(teacherPlanSummary({ role: 'teacher' }, now)).toEqual({ plan: 'free', label: 'Free', endsAtMs: null, ended: false })
  })
})

describe('planLine', () => {
  const later = new Date('2099-01-26T10:00:00Z')
  const past = new Date('2025-12-17T10:00:00Z')
  it.each([
    [{ role: 'learner', isPremium: true, subscriptionPlan: 'monthly', subscriptionExpiry: later }, 'Monthly, ends 26 Jan 2099', true],
    [{ role: 'learner', isPremium: true, subscriptionPlan: 'monthly', subscriptionExpiry: past }, 'Free (Monthly ended 17 Dec 2025)', false],
    [{ role: 'learner', learnerTrialEndsAt: later }, 'Free trial, ends 26 Jan 2099', false],
    [{ role: 'learner', learnerTrialEndsAt: past }, 'Free (free trial ended 17 Dec 2025)', false],
    [{ role: 'learner' }, 'Free', false],
    [{ role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: later }, 'Pro, ends 26 Jan 2099', true],
    [{ role: 'teacher', teacherPlan: 'pro', teacherPlanExpiresAt: past }, 'Free (Pro ended 17 Dec 2025)', false],
    [{ role: 'superAdmin' }, 'Everything is open for admins', false],
  ])('%j', (profile, text, paid) => {
    expect(planLine(profile)).toEqual({ text, paid })
  })
})
