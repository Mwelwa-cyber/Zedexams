/** A visitor never reaches a checkout: not the phone number box, not Google Play. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null, userProfile: null }) }))
let native = false
vi.mock('../../../utils/runtime', async () => ({
  ...(await vi.importActual('../../../utils/runtime')),
  isNativePlatform: () => native,
}))
vi.mock('../../../utils/lenco', () => ({ getUpgradeQuote: vi.fn(), initiateLencoPayment: vi.fn() }))
vi.mock('./PlayUpgradePanel', () => ({ default: () => <div>Google Play panel</div> }))
vi.mock('../../../utils/invoices', () => ({ resolveInvoicePdfUrl: vi.fn() }))
vi.mock('../../../contexts/DataSaverContext', () => ({ useDataSaver: () => ({ dataSaver: false }) }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))

import UpgradeModal from './UpgradeModal'
import { readSignupPlan } from '../../../utils/signupPlan'
import { readReturnTo } from '../../../utils/returnTo'

beforeEach(() => { localStorage.clear(); native = false })

function open(props) {
  const onClose = vi.fn()
  render(
    <MemoryRouter initialEntries={['/papers/p1/quiz?from=x']}>
      <UpgradeModal portal="learner" planIds={['day_pass', 'weekly', 'monthly']} onClose={onClose} {...props} />
    </MemoryRouter>,
  )
  return onClose
}

describe('UpgradeModal for a visitor', () => {
  it.each([false, true])('asks for an account first (Android app: %s)', (inApp) => {
    native = inApp
    open({ defaultPlanId: 'weekly' })
    expect(screen.getByRole('heading', { name: 'Make a free account first' })).toBeInTheDocument()
    expect(document.querySelector('input')).toBeNull()
    expect(screen.queryByText('Google Play panel')).toBeNull()
    expect(document.body.textContent).not.toMatch(/K\d/)
  })

  it('keeps the plan and the page for after sign-up, and closes', async () => {
    const onClose = open({ defaultPlanId: 'weekly' })
    const create = screen.getByRole('link', { name: 'Create a free account' })
    expect(create).toHaveAttribute('href', '/register?intent=upgrade&tier=learner')
    await userEvent.click(create)
    expect(readSignupPlan()).toEqual({ role: 'learner', planId: 'weekly' })
    expect(readReturnTo()).toBe('/papers/p1/quiz?from=x')
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps them for somebody who has an account too', async () => {
    open({ defaultPlanId: 'monthly' })
    const signIn = screen.getByRole('link', { name: 'Sign in' })
    expect(signIn).toHaveAttribute('href', '/login')
    await userEvent.click(signIn)
    expect(readSignupPlan()).toEqual({ role: 'learner', planId: 'monthly' })
  })
})
