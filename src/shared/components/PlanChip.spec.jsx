/**
 * PlanChip — who gets a chip beside the bell. The label rules themselves are in
 * scripts/test-entitlements.mjs; this pins that an empty label draws nothing.
 */
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  planChipHint,
  planChipLabel,
  planChipTone,
  resolvePlanState,
} from '../../services/entitlements/planState'

const current = vi.hoisted(() => ({ value: null }))

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../../services/entitlements', () => ({
  planChipHint: (...args) => planChipHint(...args),
  useEntitlements: () => current.value,
  useUnlockFlow: () => ({ requestUnlock: vi.fn() }),
}))

import PlanChip from './PlanChip'

function signInAs(profile, opts) {
  const planState = resolvePlanState(profile, opts)
  current.value = {
    planState,
    chipLabel: planChipLabel(planState),
    chipTone: planChipTone(planState),
  }
}

const inHours = (h) => new Date(Date.now() + h * 60 * 60 * 1000)

describe('PlanChip', () => {
  beforeEach(() => { current.value = null })

  it('draws nothing for a learner on the free plan', () => {
    signInAs({ role: 'learner' })
    const { container } = render(<PlanChip />)
    expect(container).toBeEmptyDOMElement()
  })

  it('draws nothing for a learner whose plan has ended', () => {
    signInAs({
      role: 'learner', premium: true, subscriptionPaymentId: 'p',
      subscriptionPlan: 'monthly', subscriptionExpiry: inHours(-24),
    })
    const { container } = render(<PlanChip />)
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the countdown for a learner on the free trial', () => {
    signInAs({ role: 'learner', learnerTrialEndsAt: inHours(5) })
    render(<PlanChip />)
    expect(screen.getByRole('button')).toHaveTextContent('Trial · 5 hours left')
  })

  it('keeps the count for a teacher on the free plan', () => {
    signInAs({ role: 'teacher' }, {
      used: { aiGenerationsThisMonth: 1 }, quotas: { aiGenerationsThisMonth: 3 },
    })
    render(<PlanChip surface="teacher" />)
    expect(screen.getByRole('button')).toHaveTextContent('Free · 2 of 3 left')
    // `dark:` follows the reading theme; the teacher shell follows its own.
    expect(screen.getByRole('button').className).not.toMatch(/dark:/)
  })
})
