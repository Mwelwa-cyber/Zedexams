/**
 * Settings > Guardian: the approval comes first, and only when it is wanted.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

let profile
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'kid' }, userProfile: profile, updateProfileFields: vi.fn().mockResolvedValue() }),
}))
vi.mock('../../parentPortal', () => ({
  GuardianLinkPanel: () => <section><h2>Your grown-ups</h2></section>,
  FamilyCodePanel: () => null,
}))
const send = vi.fn()
vi.mock('../../../utils/ageGateService', () => ({ sendGuardianConsentRequest: (...a) => send(...a) }))
import ParentPanel from './ParentPanel'
import { SettingsSaveProvider } from '../components/SaveContext'

const mount = () => render(
  <MemoryRouter>
    <SettingsSaveProvider>
      <Routes>
        <Route path="/" element={<ParentPanel section={{ id: 'parent', label: 'Guardian' }} />} />
        <Route path="/guardian" element={<div>ZONE ROUTE</div>} />
      </Routes>
    </SettingsSaveProvider>
  </MemoryRouter>,
)

beforeEach(() => { send.mockReset().mockResolvedValue({ ok: true, sent: 'email' }) })

describe('ParentPanel', () => {
  it('while approval is pending, asking again is the first thing on the page', async () => {
    profile = { id: 'kid', role: 'learner', isMinor: true, guardian: { consentStatus: 'pending', contact: 'mum@example.com' } }
    mount()
    const again = screen.getByRole('button', { name: /resend the link/i })
    expect(again.compareDocumentPosition(screen.getByText('Your grown-ups')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(again.compareDocumentPosition(screen.getByText('Parent details')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(again)
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Guardian Zone')).toBeNull()
  })

  it('offers the email already typed on this page, and sends it only on a tap', async () => {
    profile = {
      id: 'kid', role: 'learner', isMinor: true, guardian: { consentStatus: 'pending', contact: '' },
      learnerSettings: { parent: { email: 'dad@example.com' } },
    }
    mount()
    fireEvent.click(screen.getByRole('button', { name: /add a parent or guardian/i }))
    expect(screen.getByLabelText(/parent or guardian's email/i)).toHaveValue('dad@example.com')
    expect(send).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /send them a link/i }))
    await waitFor(() => expect(send).toHaveBeenCalledWith({ contact: 'dad@example.com', channel: 'email' }))
  })

  it('once approved, there is a way to the Guardian Zone and nothing to send', () => {
    profile = { id: 'kid', role: 'learner', isMinor: true, guardian: { consentStatus: 'granted' } }
    mount()
    expect(screen.queryByRole('button', { name: /resend/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /guardian zone/i }))
    expect(screen.getByText('ZONE ROUTE')).toBeInTheDocument()
  })

  it('says that filling in the details form sends nothing', () => {
    profile = { id: 'kid', role: 'learner', isMinor: false }
    mount()
    expect(screen.getByText(/does not send them a message/i)).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('folds the details form away until it is asked for, showing what is saved', () => {
    profile = { id: 'kid', role: 'learner', isMinor: false, learnerSettings: { parent: { name: 'Mrs Banda' } } }
    mount()
    expect(screen.queryByLabelText('Parent phone')).toBeNull()
    expect(screen.getByText('Mrs Banda')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Change their details' }))
    expect(screen.getByLabelText('Parent / guardian name')).toHaveValue('Mrs Banda')
    expect(screen.getByLabelText('Parent phone')).toBeInTheDocument()
  })
})
