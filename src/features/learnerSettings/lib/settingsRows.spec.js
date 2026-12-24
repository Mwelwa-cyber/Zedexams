import { describe, it, expect } from 'vitest'
import { guardianRow, planRowValue } from './settingsRows'

const NOW = new Date('2026-12-23T10:00:00Z')
const inDays = (n) => new Date(NOW.getTime() + n * 86_400_000)
const learner = (extra) => ({ role: 'learner', ...extra })

describe('planRowValue', () => {
  it.each([
    ['Free', learner()],
    ['Free', null],
    ['20 days left', learner({ premium: true, subscriptionPlan: 'monthly', subscriptionExpiry: inDays(20) })],
    ['1 day left', learner({ premium: true, subscriptionPlan: 'weekly', subscriptionExpiry: inDays(0.5) })],
    ['Active', learner({ premium: true })],
    ['Free trial · 1 day left', learner({ learnerTrialEndsAt: inDays(0.9) })],
    ['Ended', learner({ premium: true, subscriptionPlan: 'monthly', subscriptionExpiry: inDays(-3) })],
  ])('%s', (want, profile) => {
    expect(planRowValue(profile, NOW)).toBe(want)
  })
})

describe('guardianRow', () => {
  const desc = (guardian, extra = { isMinor: true }) => guardianRow(learner({ ...extra, guardian })).desc

  it('says waiting only when somebody was asked', () => {
    expect(desc({ consentStatus: 'pending', contact: 'mum@example.com' })).toMatch(/waiting.*send again/i)
    expect(desc({ consentStatus: 'expired', contact: 'mum@example.com' })).toMatch(/waiting.*send again/i)
    expect(desc({ consentStatus: 'pending', contact: '' })).toMatch(/ask your grown-up/i)
  })

  it('says approved, and otherwise only what the row is for', () => {
    expect(desc({ consentStatus: 'granted' })).toBe('Your account is approved')
    expect(desc(null)).toBe('Who is linked to your account')
    expect(desc(null, { isMinor: false })).toBe('Who is linked to your account')
    expect(guardianRow(null).desc).toBe('Who is linked to your account')
  })
})
