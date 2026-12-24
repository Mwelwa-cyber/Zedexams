import { describe, it, expect } from 'vitest'
import { guardianSummary } from './guardianCore'

const learner = (guardian, extra = {}) => ({ role: 'learner', isMinor: true, guardian, ...extra })

describe('guardianSummary', () => {
  it('says who was asked, how, and that nobody has answered', () => {
    const g = guardianSummary(learner({ consentStatus: 'pending', contact: '+260977123456', channel: 'whatsapp', lastSentAt: new Date('2026-12-20T10:00:00Z') }))
    expect(g.state).toBe('Waiting for an answer')
    expect(g.rows).toEqual([
      { label: 'Contact', value: '+260 977 123 456', href: 'tel:+260977123456' },
      { label: 'Asked', value: 'WhatsApp, 20 Dec 2026' },
    ])
  })
  it('dates an approval and says how it came', () => {
    const g = guardianSummary(learner({ consentStatus: 'granted', decidedAt: new Date('2026-12-01T10:00:00Z'), evidence: { via: 'payment' }, contact: 'mum@x.zm', channel: 'email' }))
    expect(g).toMatchObject({ state: 'Approved on 1 Dec 2026', tone: 'ok' })
    expect(g.rows.at(-1)).toEqual({ label: 'How', value: 'They paid for the plan' })
    expect(g.rows[0].href).toBe('mailto:mum@x.zm')
  })
  it('a "no" reads as a no, and a broken answer never reads as approved', () => {
    expect(guardianSummary(learner({ consentStatus: 'denied' })).state).toBe('Said no')
    expect(guardianSummary(learner({ consentStatus: 'yes' })).state).toBe('Waiting for an answer')
  })
  it('is empty for a learner never asked, and absent for adults and teachers', () => {
    expect(guardianSummary(learner(undefined)).state).toBe('No parent or guardian on record')
    expect(guardianSummary({ role: 'learner', isMinor: false })).toBeNull()
    expect(guardianSummary({ role: 'teacher' })).toBeNull()
  })
})
