import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FreeAllowanceNotice from './FreeAllowanceNotice'
import { PLAN_CATALOG_VERSION } from '../../../engines/payment-engine/teacherPlans'

const auth = vi.hoisted(() => ({ profile: null }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: auth.profile }) }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))

const KEY = `zedexams:allowance-notice:${PLAN_CATALOG_VERSION}`

beforeEach(() => {
  localStorage.clear()
  auth.profile = { role: 'teacher' }
})

describe('FreeAllowanceNotice', () => {
  it('shows once for free teachers and never for paid plans', () => {
    const { unmount } = render(<FreeAllowanceNotice plan="free" />)
    expect(screen.getByText('The Free plan has changed')).toBeInTheDocument()
    unmount()
    const { container } = render(<FreeAllowanceNotice plan="pro" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says what stays, and offers the free papers only to a teacher who can take them', () => {
    auth.profile = { role: 'teacher', teacherPlanActivatedAt: new Date('2026-01-01') }
    const { unmount } = render(<FreeAllowanceNotice plan="free" />)
    expect(screen.getByText(/Everything you made is still yours.*needs a plan/)).toBeInTheDocument()
    unmount()
    auth.profile = { role: 'teacher', teacherTrialOffer: { status: 'available' } }
    render(<FreeAllowanceNotice plan="free" />)
    expect(screen.getByText(/2 lesson plans, 1 scheme of work and 1 test paper with AI for free/)).toBeInTheDocument()
  })

  it('dismiss persists per catalogue revision', () => {
    const { unmount } = render(<FreeAllowanceNotice plan="free" />)
    fireEvent.click(screen.getByRole('button', { name: /dismiss this notice/i }))
    expect(localStorage.getItem(KEY)).toBe('1')
    unmount()
    const { container } = render(<FreeAllowanceNotice plan="free" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('"See my plan" fires the callback and also dismisses', () => {
    const onViewAllowance = vi.fn()
    render(<FreeAllowanceNotice plan="free" onViewAllowance={onViewAllowance} />)
    fireEvent.click(screen.getByRole('button', { name: /see my plan/i }))
    expect(onViewAllowance).toHaveBeenCalledOnce()
    expect(localStorage.getItem(KEY)).toBe('1')
    expect(screen.queryByText('The Free plan has changed')).not.toBeInTheDocument()
  })
})
