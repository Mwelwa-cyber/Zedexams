import { describe, it, expect } from 'vitest'
import { formatKwacha, paymentRows, totalPaidZMW, usagePeriod, usageRows } from './userRecordCore'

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
      { lesson_plan: 40, worksheet: 25, flashcards: 0, rubric: 0 },
      { lesson_plan: 'plans', worksheet: 'worksheets', flashcards: 'flashcards', rubric: 'rubric' },
      { plans: 'lesson plans', worksheets: 'worksheets', flashcards: 'flashcards' },
    )
    expect(rows).toEqual([
      { tool: 'lesson_plan', label: 'lesson plans', used: 3, cap: 40 },
      { tool: 'worksheet', label: 'worksheets', used: 0, cap: 25 },
      { tool: 'flashcards', label: 'flashcards', used: 1, cap: 0 },
    ])
    expect(usageRows(null, {}, {}, {})).toEqual([])
  })
})
