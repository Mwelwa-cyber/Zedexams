/**
 * The admin "Account record" card against mocked reads: sign-in times,
 * payments by and for the person, and a teacher's usage this month. Each
 * source fails on its own without blanking the others.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import UserRecordCard from './UserRecordCard'

const h = vi.hoisted(() => ({
  signIns: vi.fn(),
  payments: vi.fn(),
  usage: vi.fn(),
}))

vi.mock('../services/userSignIns', () => ({ fetchUserSignIns: (...a) => h.signIns(...a) }))
vi.mock('../services/userRecord', () => ({
  loadUserPayments: (...a) => h.payments(...a),
  loadUsage: (...a) => h.usage(...a),
}))
vi.mock('../../../hooks/useTeacherUsage', () => ({
  TOOL_TO_FEATURE: { lesson_plan: 'plans', worksheet: 'worksheets' },
  FEATURE_LABELS: { plans: 'lesson plans', worksheets: 'worksheets' },
}))

const at = (iso) => ({ toMillis: () => Date.parse(iso) })

describe('UserRecordCard', () => {
  beforeEach(() => {
    h.signIns.mockReset().mockResolvedValue({ u: { lastSignInAt: Date.parse('2026-11-02T08:00:00Z'), lastActiveAt: null } })
    h.payments.mockReset().mockResolvedValue({
      byUser: [{ id: 'p1', userId: 'u', planName: 'Pro monthly', amountZMW: 150, provider: 'google_play', status: 'confirmed', createdAt: at('2026-11-01T08:00:00Z') }],
      forUser: [],
    })
    h.usage.mockReset().mockResolvedValue({ counters: { lesson_plan: 7 } })
  })

  it('shows sign-ins, payments and teacher usage', async () => {
    render(<UserRecordCard uid="u" profile={{ role: 'teacher', teacherPlan: 'pro' }} />)
    expect(await screen.findByText('02 Nov 2026')).toBeInTheDocument()
    const row = await screen.findByTestId('payment-row')
    expect(within(row).getByText('Pro monthly')).toBeInTheDocument()
    expect(within(row).getByText('K150')).toBeInTheDocument()
    expect(within(row).getByText('Paid')).toBeInTheDocument()
    expect(within(row).getByText(/Google Play/)).toBeInTheDocument()
    expect(await screen.findByText('7 of 40')).toBeInTheDocument()
    expect(screen.queryByText('worksheets')).not.toBeInTheDocument()
    expect(h.signIns).toHaveBeenCalledWith(['u'])
  })

  it('leaves usage off for learners and says when there are no payments', async () => {
    h.payments.mockResolvedValue({ byUser: [], forUser: [] })
    render(<UserRecordCard uid="u" profile={{ role: 'learner' }} />)
    expect(await screen.findByText('No payments on record.')).toBeInTheDocument()
    expect(screen.queryByText(/Tool use this month/)).not.toBeInTheDocument()
    expect(h.usage).not.toHaveBeenCalled()
  })

  it('keeps the other sections when one source fails', async () => {
    h.signIns.mockRejectedValue(new Error('internal'))
    render(<UserRecordCard uid="u" profile={{ role: 'learner' }} />)
    expect(await screen.findByText('Could not load sign-in times right now.')).toBeInTheDocument()
    expect(await screen.findByTestId('payment-row')).toBeInTheDocument()
  })

  it('shows the confirmation email record, including a failed try', async () => {
    render(<UserRecordCard uid="u" profile={{
      role: 'learner',
      emailVerified: false,
      verificationEmail: {
        lastStatus: 'failed',
        lastSentAt: at('2026-11-01T08:00:00Z'),
        lastAttemptAt: at('2026-11-02T08:00:00Z'),
        lastFailedStage: 'send',
        lastError: 'EAUTH',
      },
    }} />)
    const box = await screen.findByTestId('verification-email')
    expect(within(box).getByText('Not yet')).toBeInTheDocument()
    expect(within(box).getByText('Last try failed')).toBeInTheDocument()
    expect(within(box).getByText(/at send · EAUTH/)).toBeInTheDocument()
  })

  it('says when there is no confirmation email on record', async () => {
    render(<UserRecordCard uid="u" profile={{ role: 'learner' }} />)
    expect(await screen.findByText(/No confirmation email on record yet/)).toBeInTheDocument()
  })
})
