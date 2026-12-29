import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

let profile
let account
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: account, userProfile: profile }),
}))
const send = vi.fn()
vi.mock('../../../utils/ageGateService', () => ({ sendGuardianConsentRequest: (...a) => send(...a) }))

import GuardianConsentBanner from './GuardianConsentBanner'

const kid = (guardian, extra = {}) => ({ role: 'learner', isMinor: true, guardian, ...extra })

beforeEach(() => { account = { uid: 'kid' }; send.mockReset().mockResolvedValue({ ok: true, sent: 'email' }) })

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

describe('GuardianConsentBanner — a learner who signs in with a parent\'s address', () => {
  const open = (props) => {
    account = { uid: 'kid', email: 'mum@family.zm' }
    render(<GuardianConsentBanner {...props} />)
    fireEvent.click(screen.getByRole('button', { name: /add a parent or guardian/i }))
  }
  const press = (name) => fireEvent.click(screen.getByRole('button', { name }))

  it.each([
    ['who skipped the question at sign-up', kid({ consentStatus: 'pending', contact: '' })],
    ['from before parents were asked', kid(undefined)],
  ])('one %s is asked whose email it is, and a parent\'s gets the one email', async (_name, p) => {
    profile = p
    open()
    expect(screen.getByText(/you sign in with mum@family\.zm/i)).toBeInTheDocument()
    for (const choice of screen.getAllByRole('radio')) expect(choice).not.toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: /parent.s or guardian.s/i }))
    expect(send).not.toHaveBeenCalled()
    press(/send the email/i)
    expect(await screen.findByText(/^sent\./i)).toBeInTheDocument()
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith({ signInAddress: true })
  })

  it('nothing goes out until they have chosen', () => {
    profile = kid({ consentStatus: 'pending', contact: '' })
    open()
    press(/^continue$/i)
    expect(screen.getByText('Please choose one.')).toBeInTheDocument()
    expect(send).not.toHaveBeenCalled()
  })

  it('"Mine" leads to the box for a grown-up\'s address, and Cancel starts over', async () => {
    profile = kid({ consentStatus: 'pending', contact: '' })
    open()
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }))
    press(/^continue$/i)
    fireEvent.change(screen.getByLabelText(/guardian's email/i), { target: { value: 'dad@family.zm' } })
    press(/send them a link/i)
    await waitFor(() => expect(send).toHaveBeenCalledWith({ contact: 'dad@family.zm', channel: 'email' }))
    press(/add a parent or guardian/i)
    press(/cancel/i)
    press(/add a parent or guardian/i)
    expect(screen.getAllByRole('radio')).toHaveLength(2)
  })

  it('does not ask when another address was typed on the page', () => {
    profile = kid({ consentStatus: 'pending', contact: '' })
    open({ initialContact: 'dad@family.zm' })
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByLabelText(/guardian's email/i)).toHaveValue('dad@family.zm')
  })

  it('somebody already asked: changing the address is the box, as before', () => {
    profile = kid({ consentStatus: 'pending', contact: 'aunt@family.zm' })
    account = { uid: 'kid', email: 'mum@family.zm' }
    render(<GuardianConsentBanner />)
    press(/use a different email/i)
    expect(screen.queryByRole('radio')).toBeNull()
  })
})
