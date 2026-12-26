import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

/**
 * GuardianConsentStep — the hand-off, after the account exists.
 *
 * The behaviour worth pinning is not the form. It is:
 *
 *   • NOTHING here can cost the learner their account. A bad number, a failed
 *     send, a closed app and an outright skip all leave a working
 *     limited-mode account behind. The moment that stops being true, the flow
 *     starts deleting children's accounts because a parent's inbox was full.
 *
 *   • Email only (2026-12-19). A WhatsApp request went out from the child's
 *     own phone and was hard to match to a learner; one email from us, and
 *     the guardian's Approve both consents and proves the inbox is theirs.
 *     The hand-over and no-contact routes stay for a guardian with no inbox.
 *
 *   • Nothing is sent before the child has seen it. The confirm screen shows
 *     the REAL outbound message, because a mistyped letter is otherwise
 *     invisible to everyone.
 *
 *   • No exit is a dead end — not "I have no grown-up's number", not a
 *     refused send, not a network failure.
 */

const mockSend = vi.fn()
const mockPreview = vi.fn()
const mockSameDevice = vi.fn()
vi.mock('../../../utils/ageGateService', () => ({
  sendGuardianConsentRequest: (...a) => mockSend(...a),
  previewGuardianConsentRequest: (...a) => mockPreview(...a),
  startSameDeviceConsent: (...a) => mockSameDevice(...a),
  recordAgeGateAttempt: vi.fn(),
  getDeviceId: () => 'device-test',
}))

const mockNative = vi.fn(() => false)
let appListener = null
vi.mock('../../../utils/runtime', async (orig) => ({
  ...(await orig()),
  isNativePlatform: () => mockNative(),
  nativePlugin: () => (mockNative()
    ? { addListener: (_event, fn) => { appListener = fn; return Promise.resolve({ remove: () => { if (appListener === fn) appListener = null } }) } }
    : null),
}))

import GuardianConsentStep from './GuardianConsentStep'

const onSent = vi.fn()
const onSkip = vi.fn()

const PREVIEW = {
  ok: true,
  dryRun: true,
  channel: 'email',
  contactDisplay: 'parent@family.com',
  allowed: true,
  preview: {
    subject: 'ZedExams: please approve Lydia\'s learning account',
    body: 'Hello,\n\nLydia has created a learner account on ZedExams.\n\nTO APPROVE:\nzedexams.com/consent/·····',
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  mockPreview.mockResolvedValue(PREVIEW)
  mockSend.mockResolvedValue({ ok: true, sent: 'email', contactDisplay: 'parent@family.com' })
  mockSameDevice.mockResolvedValue({ ok: true, consentUrl: 'https://zedexams.com/consent?token=abc' })
  vi.stubGlobal('open', vi.fn())
})

function setup(props = {}) {
  return render(<GuardianConsentStep onSent={onSent} onSkip={onSkip} childName="Lydia" {...props} />)
}

async function typeContactAndContinue(value = 'parent@family.com') {
  fireEvent.change(screen.getByLabelText(/their email address/i), { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: /send the email/i }))
}

describe('GuardianConsentStep — asking', () => {
  it('asks for an email address only, with no WhatsApp choice', () => {
    setup()
    expect(screen.getByLabelText(/their email address/i)).toHaveAttribute('type', 'email')
    expect(screen.queryByRole('button', { name: /whatsapp/i })).toBeNull()
    expect(screen.queryByRole('group', { name: /how to reach them/i })).toBeNull()
  })

  it('says one tap on Approve both says yes and confirms the email', () => {
    setup()
    expect(screen.getByText(/one tap on approve says yes and shows us the email is\s+theirs/i)).toBeInTheDocument()
  })

  it('says what the contact is used for, next to the field', () => {
    setup()
    expect(screen.getByText(/only use this to ask permission/i)).toBeInTheDocument()
    expect(screen.getByText(/never sell it or send adverts/i)).toBeInTheDocument()
  })

  it('tells the learner they can start now', () => {
    setup()
    expect(screen.getByText(/start learning while you wait/i)).toBeInTheDocument()
  })

  it('tells an email sign-up that their own email is checked next', () => {
    setup({ emailCheckNext: true })
    expect(screen.getByText(/after this we check your own email/i)).toBeInTheDocument()
    expect(screen.queryByText(/start learning while you wait/i)).toBeNull()
  })

  it('refuses an address that cannot be one, without a round trip', async () => {
    setup()
    await typeContactAndContinue('not-an-email')
    await waitFor(() =>
      expect(screen.getByText(/doesn't look like an email address/i)).toBeInTheDocument())
    expect(mockPreview).not.toHaveBeenCalled()
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('never offers to delete or abandon the account', () => {
    setup()
    expect(screen.queryByRole('button', { name: /cancel|delete|start over/i })).toBeNull()
  })

  it('can be skipped', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /i'll do this later/i }))
    expect(onSkip).toHaveBeenCalled()
  })
})

describe('GuardianConsentStep — confirming before sending', () => {
  it('shows the address back and the real message, and sends nothing yet', async () => {
    setup()
    await typeContactAndContinue()
    await waitFor(() => expect(screen.getByText(/check this is right/i)).toBeInTheDocument())

    // Echoed back as it will be used, so a wrong letter is visible.
    expect(screen.getByText('parent@family.com')).toBeInTheDocument()
    expect(screen.getByTestId('guardian-message-preview')).toHaveTextContent(
      /Lydia has created a learner account/i)
    expect(mockPreview).toHaveBeenCalledWith({ contact: 'parent@family.com', channel: 'email' })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('sends only once the child confirms', async () => {
    setup()
    await typeContactAndContinue()
    await waitFor(() => screen.getByRole('button', { name: /yes, send it/i }))
    fireEvent.click(screen.getByRole('button', { name: /yes, send it/i }))

    await waitFor(() =>
      expect(mockSend).toHaveBeenCalledWith({ contact: 'parent@family.com', channel: 'email' }))
    // The email goes from our side: nothing opens on the child's phone.
    expect(window.open).not.toHaveBeenCalled()
    expect(onSent).toHaveBeenCalledWith({ guardianContact: 'parent@family.com', channel: 'email' })
  })

  it('warns about a wrong letter without saying the account is locked', async () => {
    setup()
    await typeContactAndContinue()
    await waitFor(() => screen.getByRole('button', { name: /yes, send it/i }))
    expect(screen.getByText(/if one letter is wrong/i)).toBeInTheDocument()
    expect(screen.queryByText(/locked/i)).toBeNull()
    // Nothing has failed yet, so there is nothing to carry on from.
    expect(screen.queryByRole('button', { name: /carry on/i })).toBeNull()
  })

  it('lets the child go back and fix the address', async () => {
    setup()
    await typeContactAndContinue()
    await waitFor(() => screen.getByRole('button', { name: /change the address/i }))
    fireEvent.click(screen.getByRole('button', { name: /change the address/i }))
    expect(screen.getByLabelText(/their email address/i)).toBeInTheDocument()
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('reports the server\'s refusal in the server\'s words', async () => {
    // Their own contact, a contact that already learns here, the send ladder:
    // the server is the side that knows which, so its sentence is the one the
    // child reads.
    mockPreview.mockRejectedValue(Object.assign(new Error(
      'This is your own contact. Use a grown-up\'s one.'), { code: 'functions/invalid-argument' }))
    setup()
    await typeContactAndContinue()
    await waitFor(() => expect(screen.getByText(/this is your own contact/i)).toBeInTheDocument())
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('says when the next message may go, instead of just refusing', async () => {
    mockPreview.mockResolvedValue({
      ...PREVIEW, allowed: false,
      refusal: 'We already sent a message. You can send another one in 15 minutes.',
    })
    setup()
    await typeContactAndContinue()
    await waitFor(() => expect(screen.getByText(/in 15 minutes/i)).toBeInTheDocument())
  })

  it('keeps the learner moving when the send fails', async () => {
    // The account exists. A failed send is a message to retry, not a dead end.
    mockSend.mockRejectedValue(new Error('smtp down'))
    setup()
    await typeContactAndContinue()
    await waitFor(() => screen.getByRole('button', { name: /yes, send it/i }))
    fireEvent.click(screen.getByRole('button', { name: /yes, send it/i }))
    await waitFor(() =>
      expect(screen.getByText(/try again later in settings, under guardian/i)).toBeInTheDocument())
    expect(onSent).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /carry on, i'll send it later/i }))
    expect(onSkip).toHaveBeenCalled()
  })
})

describe('GuardianConsentStep — the grown-up in the room', () => {
  it('offers the hand-over on the asking screen, not as a fallback', () => {
    setup()
    expect(screen.getByText(/is your grown-up here right now/i)).toBeInTheDocument()
  })

  it('lands on the same consent page the emailed link opens', async () => {
    const assign = vi.fn()
    Object.defineProperty(window, 'location', {
      value: { ...window.location, assign }, writable: true, configurable: true,
    })
    setup()
    fireEvent.click(screen.getByText(/is your grown-up here right now/i))
    await waitFor(() => screen.getByRole('heading', { name: /pass the phone/i }))
    fireEvent.click(screen.getByRole('button', { name: /i'm the grown-up/i }))

    await waitFor(() => expect(mockSameDevice).toHaveBeenCalled())
    // A full navigation to the server-rendered page — not a route change, and
    // not a second consent screen of our own that would write a different
    // record.
    expect(assign).toHaveBeenCalledWith('https://zedexams.com/consent?token=abc')
  })

  it('goes back to messaging when they are not here after all', async () => {
    setup()
    fireEvent.click(screen.getByText(/is your grown-up here right now/i))
    await waitFor(() => screen.getByRole('button', { name: /not here — send a message/i }))
    fireEvent.click(screen.getByRole('button', { name: /not here — send a message/i }))
    expect(screen.getByLabelText(/their email address/i)).toBeInTheDocument()
  })
})

// In the app the approval page opens in the phone's browser, and this screen
// stays behind it.
describe('GuardianConsentStep — the grown-up in the room, in the Android app', () => {
  const openPage = async (props) => {
    Object.defineProperty(window, 'location', {
      value: { ...window.location, assign: vi.fn() }, writable: true, configurable: true,
    })
    const view = render(<GuardianConsentStep onSent={onSent} onSkip={onSkip} childName="Lydia" {...props} />)
    fireEvent.click(screen.getByText(/is your grown-up here right now/i))
    fireEvent.click(await screen.findByRole('button', { name: /i'm the grown-up/i }))
    await screen.findByRole('heading', { name: /approval page is open in your browser/i })
    return view
  }
  beforeEach(() => mockNative.mockReturnValue(true))
  afterEach(() => mockNative.mockReturnValue(false))

  it('is not stuck: the page can be opened again, or left for later', async () => {
    await openPage()
    expect(screen.getByText(/come back here when it is done/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /open the page again/i }))
    await waitFor(() => expect(window.location.assign).toHaveBeenCalledTimes(2))
    fireEvent.click(await screen.findByRole('button', { name: /do this later/i }))
    expect(onSkip).toHaveBeenCalled()
  })

  it('reads the account again on the way back, and says yes when it is yes', async () => {
    const onCheckApproval = vi.fn().mockResolvedValue()
    const { rerender } = await openPage({ onCheckApproval })
    await waitFor(() => expect(appListener).toBeTypeOf('function'))
    appListener({ isActive: true })
    expect(onCheckApproval).toHaveBeenCalledTimes(1)
    rerender(<GuardianConsentStep onSent={onSent} onSkip={onSkip} childName="Lydia" approved onCheckApproval={onCheckApproval} />)
    expect(screen.getByRole('heading', { name: /your grown-up said yes/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /start learning/i }))
    expect(onSkip).toHaveBeenCalled()
  })
})

describe('GuardianConsentStep — no grown-up to name', () => {
  it('routes to a person, never to a blocked state', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /tell us and we'll help/i }))
    await waitFor(() => screen.getByRole('heading', { name: /we'll help you sort this out/i }))

    // Three live exits: a ticket, WhatsApp, email — plus lessons.
    expect(screen.getByRole('button', { name: /send us a message/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /whatsapp us/i })).toHaveAttribute(
      'href', 'https://wa.me/260977740465')
    expect(screen.getByRole('link', { name: /email us/i })).toHaveAttribute(
      'href', 'mailto:support@zedexams.com')

    fireEvent.click(screen.getByRole('button', { name: /keep learning for now/i }))
    expect(onSkip).toHaveBeenCalled()
  })
})
