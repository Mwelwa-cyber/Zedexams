import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

let profile
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'kid' }, userProfile: profile }),
}))
const send = vi.fn()
vi.mock('../../../utils/ageGateService', () => ({ sendGuardianConsentRequest: (...a) => send(...a) }))

import GuardianConsentBanner from './GuardianConsentBanner'

const kid = (guardian, extra = {}) => ({ role: 'learner', isMinor: true, guardian, ...extra })

beforeEach(() => { send.mockReset().mockResolvedValue({ ok: true, sent: 'email' }) })

describe('GuardianConsentBanner', () => {
  it.each([
    ['approved', kid({ consentStatus: 'granted' })],
    ['an adult', kid(null, { isMinor: false })],
    ['a teacher', { role: 'teacher' }],
    ['no profile yet', null],
  ])('draws nothing for %s', (_name, p) => {
    profile = p
    const { container } = render(<GuardianConsentBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('pending: names who was asked and sends the same message again', async () => {
    profile = kid({ consentStatus: 'pending', contact: 'mum@example.com' })
    render(<GuardianConsentBanner />)
    expect(screen.getByText('mum@example.com')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /resend the link/i }))
    expect(await screen.findByText(/^sent\./i)).toBeInTheDocument()
    expect(send).toHaveBeenCalledWith(undefined)
  })

  it('pending: a wrong address can be changed here', async () => {
    profile = kid({ consentStatus: 'pending', contact: 'mum@exmple.com' })
    render(<GuardianConsentBanner />)
    fireEvent.click(screen.getByRole('button', { name: /use a different email/i }))
    fireEvent.change(screen.getByLabelText(/guardian's email/i), { target: { value: 'mum@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /send them a link/i }))
    await waitFor(() => expect(send).toHaveBeenCalledWith({ contact: 'mum@example.com', channel: 'email' }))
  })

  it('a learner who skipped the question is asked for a contact, not offered a resend to nobody', () => {
    profile = kid({ consentStatus: 'pending', contact: '' })
    render(<GuardianConsentBanner />)
    expect(screen.queryByRole('button', { name: /resend/i })).toBeNull()
    expect(screen.getByRole('button', { name: /add a parent or guardian/i })).toBeInTheDocument()
  })

  it('shows the server\'s own words when it says how long to wait', async () => {
    send.mockRejectedValue(Object.assign(new Error('You can send another one in 15 minutes.'), { code: 'functions/resource-exhausted' }))
    profile = kid({ consentStatus: 'pending', contact: 'mum@example.com' })
    render(<GuardianConsentBanner />)
    fireEvent.click(screen.getByRole('button', { name: /resend the link/i }))
    expect(await screen.findByText(/in 15 minutes/i)).toBeInTheDocument()
  })
})
