/**
 * Register.jsx — the sign-up flow.
 *
 * Two things are pinned here. The first is the original one: friendly
 * field-level validation via src/utils/formValidation.js — an invalid submit
 * names the exact field inline (no native browser bubble), blocks the
 * register() call, and a valid submit proceeds.
 *
 * The second is the reason the page became a sequence of screens. The age
 * question used to sit inside the email form while "Sign up with Google" sat
 * above it, so a learner who tapped Google created an account with no
 * declared age at all. An age screen one button avoids is not an age screen,
 * and these tests are what stops that regressing — they assert on what is
 * REACHABLE, not on what is displayed, because the bypass was never a visual
 * problem.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({
  default: {},
  auth: {},
  db: {},
  googleProvider: {},
  whenAppCheckReady: vi.fn(() => Promise.resolve({ initialized: true })),
  warmAuthAttestation: vi.fn(),
  assertAuthAttested: vi.fn(() => Promise.resolve({ ok: true, reason: 'attested' })),
}))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../../utils/referrals', () => ({ captureReferralFromUrl: () => null }))
// The age gate calls the retry-cooldown endpoint before routing, and the
// guardian step calls the consent sender. Stub both; each has its own spec.
const mockSendGuardianConsent = vi.fn()
const mockPreviewGuardianConsent = vi.fn()
vi.mock('../../../utils/ageGateService', () => ({
  recordAgeGateAttempt: vi.fn().mockResolvedValue({ blocked: false }),
  sendGuardianConsentRequest: (...a) => mockSendGuardianConsent(...a),
  previewGuardianConsentRequest: (...a) => mockPreviewGuardianConsent(...a),
  startSameDeviceConsent: vi.fn(),
  getDeviceId: () => 'device-test',
  releaseAgeGateDevice: vi.fn().mockResolvedValue({ released: true }),
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useNavigate: () => mockNavigate }
})

import { useAuth } from '../../../contexts/AuthContext'
import { auth } from '../../../firebase/config'
import { declaredPageParent } from '../../../shared/utils/navHistoryCore.js'
import Register from './Register'

const mockRegister = vi.fn()
const mockLoginWithGoogle = vi.fn()
const mockEnsureUserProfile = vi.fn()

function setAuth(overrides = {}) {
  useAuth.mockReturnValue({
    register: mockRegister,
    loginWithGoogle: mockLoginWithGoogle,
    ensureUserProfile: mockEnsureUserProfile,
    ...overrides,
  })
}

function mount(initialEntry = '/register') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Register />
    </MemoryRouter>,
  )
}

/** Role select → Continue. */
function pickRole(name) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(name, 'i') }))
  fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
}

/**
 * Type a date into the age screen and confirm it.
 *
 * `month` is a real calendar month (1–12), not the zero-based index the three
 * `<select>`s used to take — the screen is three numeric fields now, and the
 * value that reaches it is the one a thumb types.
 */
async function answerAge({ day, month, year }) {
  await waitFor(() => expect(screen.getByLabelText(/^day$/i)).toBeInTheDocument())
  fireEvent.change(screen.getByLabelText(/^day$/i), { target: { value: String(day).padStart(2, '0') } })
  fireEvent.change(screen.getByLabelText(/^month$/i), { target: { value: String(month).padStart(2, '0') } })
  fireEvent.change(screen.getByLabelText(/^year$/i), { target: { value: String(year) } })
  fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
}

/** Walk an adult learner all the way to the auth screen. */
async function renderRegister() {
  const result = mount()
  pickRole('learner')
  await answerAge({ day: 1, month: 1, year: 1990 })
  await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
  return result
}

function fillValidLearner() {
  fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Test User' } })
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'learner@school.com' } })
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'pass123' } })
  // No grade or school field: both are asked in the setup wizard (/setup),
  // and LearnerSetupGate routes any learner without a grade there.
  // No grade field: it moved to the setup wizard's first step (/setup), and
  // LearnerSetupGate routes any learner without one there. The assertion that
  // it is really gone is its own test below.
}

it('does not ask a learner for their grade — that is the setup wizard\'s first step', async () => {
  await renderRegister()
  expect(screen.queryByLabelText(/^grade$/i)).toBeNull()
  // Nor their school: it is asked beside the grade, in the setup wizard.
  expect(screen.queryByLabelText(/school name/i)).toBeNull()
  expect(screen.getByText(/add your grade on the next screen/i)).toBeInTheDocument()
})

it('caps the full name, so a very long name cannot break menus and register rows', async () => {
  await renderRegister()
  // 80 = NAME_MAX_LENGTH in src/config/nameLimits.js.
  expect(screen.getByLabelText(/full name/i)).toHaveAttribute('maxlength', '80')
})

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  localStorage.clear()
  setAuth()
  mockSendGuardianConsent.mockResolvedValue({ ok: true, sent: 'email' })
})

// ── The bypass this rework closes ─────────────────────────────────

describe('Register — the age screen comes before every sign-up method', () => {
  it('offers no way to sign up on the role screen', () => {
    mount()
    expect(screen.queryByRole('button', { name: /google/i })).toBeNull()
    expect(screen.queryByLabelText(/^password$/i)).toBeNull()
  })

  it('shows a learner the age screen and no Google button (criterion 1)', async () => {
    mount()
    pickRole('learner')
    await waitFor(() => expect(screen.getByText(/when were you born/i)).toBeInTheDocument())
    // The whole point: the Google button does not exist yet.
    expect(screen.queryByRole('button', { name: /google/i })).toBeNull()
  })

  it('shows a learner the email form only after the age screen (criterion 2)', async () => {
    mount()
    pickRole('learner')
    await waitFor(() => expect(screen.getByText(/when were you born/i)).toBeInTheDocument())
    expect(screen.queryByLabelText(/full name/i)).toBeNull()
    await answerAge({ day: 1, month: 1, year: 1990 })
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /google/i })).toBeInTheDocument()
  })

  it('redirects a deep link to the learner auth step back to the age screen (criterion 6)', async () => {
    // ?step=auth on the default (learner) role, with no date on file. The URL
    // proposes; resolveStep decides — and it lands on the age screen without
    // ever rendering a sign-up method.
    mount('/register?step=auth')
    await waitFor(() => expect(screen.getByText(/when were you born/i)).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /google/i })).toBeNull()
    expect(screen.queryByLabelText(/^password$/i)).toBeNull()
  })

  it('redirects a deep link to the guardian step too — there is no account yet', async () => {
    mount('/register?step=guardian')
    await waitFor(() => expect(screen.getByText(/when were you born/i)).toBeInTheDocument())
    expect(screen.queryByLabelText(/their phone number/i)).toBeNull()
  })

  it('locks a returning learner to their first answer (criterion 5)', async () => {
    mount()
    pickRole('learner')
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())

    // Back out to the age screen the way a user would — a fresh visit to the
    // page on the same device, inside the 24-hour window.
    const second = mount()
    fireEvent.click(second.getByRole('button', { name: /learner/i }))
    fireEvent.click(second.getByRole('button', { name: /^continue$/i }))
    await waitFor(() => expect(second.getByLabelText(/^year$/i)).toBeInTheDocument())
    expect(second.getByLabelText(/^year$/i).value).toBe('2015')
    expect(second.getByLabelText(/^year$/i)).toBeDisabled()
  })
})

// ── There is no parent sign-up ────────────────────────────────────

describe('Register — a parent does not register', () => {
  it('offers Learner and Teacher, and no Parent card', () => {
    mount()
    expect(screen.getByRole('button', { name: /learner/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /teacher/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /parent/i })).toBeNull()
  })

  it('tells a parent they need no account, and what to do instead', () => {
    mount()
    const hint = screen.getByTestId('parent-hint')
    expect(hint.textContent).toMatch(/are you a parent/i)
    expect(hint.textContent).toMatch(/do not need an account/i)
    expect(hint.textContent).toMatch(/mobile money number/i)
  })

  it('uses the same frame as sign in, with one main heading', () => {
    const { container } = mount()
    expect(container.querySelector('.auth-page')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: /create your account/i })).toBeInTheDocument()
  })

  it('tells a learner on step 1 that a grown-up under-18 gets an email', () => {
    mount()
    // Learner is the default pick on the role screen.
    expect(screen.getByTestId('grown-up-hint').textContent).toMatch(/email your grown-up/i)
    fireEvent.click(screen.getByRole('button', { name: /teacher/i }))
    expect(screen.queryByTestId('grown-up-hint')).toBeNull()
  })

  it('shows the Terms & Conditions and Privacy Policy ABOVE both sign-up buttons', async () => {
    // Below the Create button, a learner who tapped Google never passed it.
    await renderRegister()
    const terms = screen.getByTestId('signup-terms')
    expect(terms.textContent).toMatch(/by signing up, you agree to our terms & conditions and privacy policy/i)
    expect(terms.textContent).toMatch(/your grown-up will be asked to agree too/i)
    expect(screen.getByRole('link', { name: 'Terms & Conditions' })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy')
    const google = screen.getByRole('button', { name: /google/i })
    expect(terms.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText(/terms of service/i)).toBeNull()
  })

  it('does not let ?role=parent preselect a parent account', () => {
    // An old marketing link must land on the learner default rather than on a
    // flow that would create a parent account.
    mount('/register?role=parent')
    expect(screen.queryByRole('button', { name: /parent/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
    // Learner is the default, so Continue goes to the AGE screen, not to auth.
    expect(screen.queryByLabelText(/full name/i)).toBeNull()
  })
})

// ── Teachers are not asked ────────────────────────────────────────

describe('Register — teachers (criterion 7)', () => {
  it('asks a teacher for no date of birth at all', async () => {
    mount()
    pickRole('teacher')
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    expect(screen.queryByLabelText(/^day$/i)).toBeNull()
    expect(screen.queryByLabelText(/^month$/i)).toBeNull()
    expect(screen.queryByLabelText(/^year$/i)).toBeNull()
    expect(screen.queryByText(/when were you born/i)).toBeNull()
  })

  it('blocks the email sign-up until the 18+ box is ticked', async () => {
    mount()
    pickRole('teacher')
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /create teacher account/i }))
    await waitFor(() =>
      expect(screen.getByText(/confirm that you are 18 years or older/i)).toBeInTheDocument(),
    )
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it('blocks the Google sign-up until the 18+ box is ticked', async () => {
    // A deviation from the brief, stated in Register.jsx: there is no
    // post-Google completion step in this codebase to carry the confirmation,
    // so the same checkbox gates both methods.
    mount()
    pickRole('teacher')
    await waitFor(() => expect(screen.getByRole('button', { name: /google/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /google/i }))
    await waitFor(() =>
      expect(screen.getByText(/confirm that you are 18 years or older/i)).toBeInTheDocument(),
    )
    expect(mockLoginWithGoogle).not.toHaveBeenCalled()
  })

  it('sends the attestation as a boolean, never as a date', async () => {
    mockRegister.mockResolvedValue({ user: { uid: 'uid-1' } })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-1', role: 'teacher' })
    mount()
    pickRole('teacher')
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    fireEvent.click(screen.getByLabelText(/18 years or older/i))
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'T Banda' } })
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 't@school.com' } })
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'pass123' } })
    fireEvent.click(screen.getByRole('button', { name: /create teacher account/i }))

    await waitFor(() => expect(mockRegister).toHaveBeenCalledTimes(1))
    const extras = mockRegister.mock.calls[0][6]
    expect(extras.ageConfirmed18Plus).toBe(true)
    expect(extras).not.toHaveProperty('dob')
  })

  it('asks a teacher for the same things on email as on Google: no school, subjects or province', async () => {
    // Both routes now set these later, in Settings > School and the Teaching
    // Profile. Before, the email form asked for all three and Google for none.
    mount()
    pickRole('teacher')
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    expect(screen.queryByLabelText(/school name/i)).toBeNull()
    expect(screen.queryByLabelText(/^province$/i)).toBeNull()
    expect(screen.queryByLabelText(/^mathematics$/i)).toBeNull()
    expect(screen.getByText(/add your school, subjects and province in settings/i)).toBeInTheDocument()
  })
})

// ── The guardian hand-off ─────────────────────────────────────────

describe('Register — minors (criterion 3)', () => {
  async function signUpAsMinor({ owner = 'Mine' } = {}) {
    mockRegister.mockResolvedValue({ user: { uid: 'uid-1' } })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-1', role: 'learner' })
    mount()
    pickRole('learner')
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    fillValidLearner()
    fireEvent.click(screen.getByRole('radio', { name: owner }))
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))
    await waitFor(() => expect(mockRegister).toHaveBeenCalledTimes(1))
  }

  it('creates the account FIRST, then asks for a guardian', async () => {
    // The ordering is the point: nothing on the guardian screen can cost the
    // learner the account, and skipping it leaves a working limited-mode one.
    await signUpAsMinor()
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /how can we reach your grown-up/i })).toBeInTheDocument(),
    )
    // No dashboard navigation yet — the flow continues on this page.
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('does not ask the learner for a guardian before the account exists', async () => {
    mount()
    pickRole('learner')
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    expect(screen.queryByLabelText(/parent or guardian/i)).toBeNull()
  })

  it('confirms the email before sending it, then says who it went to', async () => {
    // Nothing goes out until the child has seen the address echoed back and
    // the message the adult will receive. A mistyped letter is otherwise
    // invisible to everyone: the child waits, the guardian got nothing.
    // Email only since 2026-12-19 — there is no WhatsApp choice to make.
    mockPreviewGuardianConsent.mockResolvedValue({
      ok: true, dryRun: true, channel: 'email', allowed: true,
      contactDisplay: 'parent@family.com',
      preview: { subject: 'Please approve', body: 'Hello! Please approve this account.' },
    })
    mockSendGuardianConsent.mockResolvedValue({
      ok: true, sent: 'email', contactDisplay: 'parent@family.com',
    })

    await signUpAsMinor()
    await waitFor(() => expect(screen.getByLabelText(/their email address/i)).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /whatsapp/i })).toBeNull()
    fireEvent.change(screen.getByLabelText(/their email address/i), {
      target: { value: 'parent@family.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: /send the email/i }))

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /check this is right/i })).toBeInTheDocument())
    expect(mockSendGuardianConsent).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /yes, send it/i }))
    await waitFor(() =>
      expect(mockSendGuardianConsent).toHaveBeenCalledWith({
        contact: 'parent@family.com', channel: 'email',
      }),
    )
    await waitFor(() => expect(screen.getByText(/message sent/i)).toBeInTheDocument())
    // Waiting is not blocking, but an email sign-up has one step left first.
    expect(screen.getByText(/you can use these after you check your email/i)).toBeInTheDocument()
    expect(screen.getByText(/step 4 of 5/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /next: check your email/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/verify-email', { replace: true })
    expect(screen.getByText('parent@family.com')).toBeInTheDocument()
  })

  it('remembers past the guardian screen that the email could not be sent', async () => {
    mockRegister.mockResolvedValue({ user: { uid: 'uid-1' }, verificationEmailSent: false })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-1', role: 'learner' })
    mount()
    pickRole('learner')
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    fillValidLearner()
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }))
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))
    fireEvent.click(await screen.findByRole('button', { name: /i'll do this later/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/verify-email', {
      replace: true, state: { verificationSendFailed: true },
    })
  })

  it('sends only the date of birth with the signup — no guardian contact yet', async () => {
    await signUpAsMinor()
    const extras = mockRegister.mock.calls[0][6]
    expect(extras.dob).toBe('2015-06-03')
    expect(extras).not.toHaveProperty('guardian')
    // Their own address: it still gets the ordinary link.
    expect(extras).not.toHaveProperty('verificationEmail')
  })

  it('asks whose email it is, with nothing picked, and will not guess', async () => {
    mount()
    pickRole('learner')
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toBeInTheDocument())
    for (const choice of screen.getAllByRole('radio')) expect(choice).not.toBeChecked()
    fillValidLearner()
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))
    expect(await screen.findByText('Please choose one.')).toBeInTheDocument()
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it('a grown-up\'s address gets one message, and the grown-up step is skipped', async () => {
    mockSendGuardianConsent.mockResolvedValue({ ok: true, sent: 'email' })
    await signUpAsMinor({ owner: /parent.s or guardian.s/i })
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/verify-email', {
      replace: true, state: { parentsEmail: true },
    }))
    expect(mockRegister.mock.calls[0][6].verificationEmail).toBe(false)
    expect(mockSendGuardianConsent).toHaveBeenCalledTimes(1)
    expect(mockSendGuardianConsent).toHaveBeenCalledWith({ signInAddress: true })
    expect(screen.queryByRole('heading', { name: /how can we reach your grown-up/i })).toBeNull()
  })

  it('says so on the next page when that one message could not be sent', async () => {
    mockSendGuardianConsent.mockRejectedValue({ code: 'functions/unavailable' })
    await signUpAsMinor({ owner: /parent.s or guardian.s/i })
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/verify-email', {
      replace: true, state: { parentsEmail: true, verificationSendFailed: true },
    }))
  })
})

describe('Register — adult learners (criterion 4)', () => {
  it('never sees the guardian screen', async () => {
    mockRegister.mockResolvedValue({ user: { uid: 'uid-1' } })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-1', role: 'learner' })
    await renderRegister()
    fillValidLearner()
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/verify-email', { replace: true }))
    expect(screen.queryByText(/ask a parent or guardian/i)).toBeNull()
  })

  it('asks for an email they can open, and tells the next page when the email did not go', async () => {
    mockRegister.mockResolvedValue({ user: { uid: 'uid-1' }, verificationEmailSent: false })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-1', role: 'learner' })
    await renderRegister()
    expect(screen.getByText(/use an email you can open now/i)).toBeInTheDocument()
    fillValidLearner()
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/verify-email', {
      replace: true, state: { verificationSendFailed: true },
    }))
  })
})

// ── Existing accounts ─────────────────────────────────────────────

describe('Register — an existing account short-circuits (criterion 8)', () => {
  it('sends a returning Google user straight to their dashboard', async () => {
    mockLoginWithGoogle.mockResolvedValue({ user: { uid: 'uid-9' }, isNewAccount: false })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-9', role: 'learner' })
    mount()
    pickRole('learner')
    // Deliberately a minor's date: even so, an existing account must not be
    // pushed into the guardian flow or have its stored birthday rewritten.
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByRole('button', { name: /google/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /google/i }))

    await waitFor(() => expect(mockNavigate).toHaveBeenCalled())
    expect(screen.queryByText(/ask a parent or guardian/i)).toBeNull()
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it.each([
    ['read first', () => { mockLoginWithGoogle.mockResolvedValue({ user: { uid: 'uid-9' }, isNewAccount: false }) }],
    ['refused half way', () => { mockLoginWithGoogle.mockImplementation(async () => { auth.currentUser = null; throw Object.assign(new Error('x'), { code: 'permission-denied' }) }) }],
  ])('takes a paused account to the sign-in page, which says why (%s)', async (_how, google) => {
    google()
    mockEnsureUserProfile.mockImplementation(async () => { auth.currentUser = null; return { uid: 'uid-9', status: 'suspended' } })
    mount()
    pickRole('learner')
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByRole('button', { name: /google/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /google/i }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true }))
    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/google sign-in failed/i)).toBeNull()
    delete auth.currentUser
  })

  it('routes a NEW minor Google sign-up to the guardian screen instead', async () => {
    mockLoginWithGoogle.mockResolvedValue({ user: { uid: 'uid-10' }, isNewAccount: true })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-10', role: 'learner' })
    mount()
    pickRole('learner')
    await answerAge({ day: 3, month: 6, year: 2015 })
    await waitFor(() => expect(screen.getByRole('button', { name: /google/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /google/i }))

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /how can we reach your grown-up/i })).toBeInTheDocument(),
    )
    // And the date reached the account-creating call, with how it was
    // arrived at — a typed date and one estimated from a grade are not the
    // same evidence, and only the write path can record the difference.
    expect(mockLoginWithGoogle).toHaveBeenCalledWith({
      role: 'learner', onboarding: { dob: '2015-06-03', dobSource: 'typed' },
    })
    // Google goes straight in, so no email step is counted or mentioned.
    expect(screen.getByText(/step 4 of 4/i)).toBeInTheDocument()
    expect(screen.getByText(/start learning while you wait/i)).toBeInTheDocument()
  })

  it('asks a minor on Google whose address it is, once the address is known', async () => {
    setAuth({ currentUser: { uid: 'uid-10', email: 'mum@gmail.com' } })
    mockLoginWithGoogle.mockResolvedValue({ user: { uid: 'uid-10' }, isNewAccount: true })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-10', role: 'learner' })
    mockSendGuardianConsent.mockResolvedValue({ ok: true, sent: 'email', contactDisplay: 'mum@gmail.com' })
    sessionStorage.setItem('zedexams:signup', JSON.stringify({
      role: 'learner', step: 'guardian', provider: 'google', isMinor: true, dob: '2015-06-03', accountCreated: true,
    }))
    mount()
    fireEvent.click(await screen.findByRole('radio', { name: /parent.s or guardian.s/i }))
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
    await waitFor(() => expect(mockSendGuardianConsent).toHaveBeenCalledWith({ signInAddress: true }))
    expect(await screen.findByText(/message sent/i)).toBeInTheDocument()
    expect(screen.getByText('mum@gmail.com')).toBeInTheDocument()
  })
})

// ── The original validation behaviour, unchanged ──────────────────

describe('Register — friendly field validation', () => {
  it('shows inline field errors on an empty submit and does not call register()', async () => {
    await renderRegister()
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))

    await waitFor(() =>
      expect(screen.getByText('Please enter your full name.')).toBeInTheDocument(),
    )
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument()
    expect(mockRegister).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('rejects an invalid email with the friendly message', async () => {
    await renderRegister()
    fillValidLearner()
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))

    await waitFor(() =>
      expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument(),
    )
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it('has no Confirm password field — the eye button shows what was typed', async () => {
    await renderRegister()
    expect(screen.queryByLabelText(/confirm password/i)).toBeNull()
    expect(screen.getByText(/tap the eye to check what you typed/i)).toBeInTheDocument()
  })

  it('refuses a password that ends in a space, and never calls register', async () => {
    // The reported bug. Firebase Auth stores the password byte-for-byte, so
    // 'pass123 ' and 'pass123' are two different credentials: accepting the
    // padded one mints an account whose owner can never type their way back
    // in, and the sign-in screen cannot diagnose it. See
    // src/utils/passwordPolicy.js.
    await renderRegister()
    fillValidLearner()
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'pass123 ' } })
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))

    await waitFor(() =>
      expect(screen.getByText('Your password cannot start or end with a space.')).toBeInTheDocument(),
    )
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it('accepts a passphrase with an interior space', async () => {
    // Deliberately NOT refused: a passphrase is the strongest thing a learner
    // will actually remember, so only the edges are policed.
    await renderRegister()
    fillValidLearner()
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'my dog rex' } })
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))

    await waitFor(() => expect(mockRegister).toHaveBeenCalled())
    expect(mockRegister.mock.calls[0][1]).toBe('my dog rex')
  })

  it('clears a field error once the user starts fixing it', async () => {
    await renderRegister()
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))
    await waitFor(() =>
      expect(screen.getByText('Please enter your full name.')).toBeInTheDocument(),
    )
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'A' } })
    expect(screen.queryByText('Please enter your full name.')).not.toBeInTheDocument()
  })

  it('submits when every field is valid', async () => {
    mockRegister.mockResolvedValue({ user: { uid: 'uid-1' } })
    mockEnsureUserProfile.mockResolvedValue({ uid: 'uid-1', role: 'learner' })
    await renderRegister()
    fillValidLearner()
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))

    await waitFor(() => expect(mockRegister).toHaveBeenCalledTimes(1))
    expect(mockRegister).toHaveBeenCalledWith(
      // The grade argument is now empty: the account is created without one
      // and the setup wizard writes it. LearnerSetupGate is what guarantees a
      // grade-less learner never reaches a screen that needs one.
      // Grade and school are both empty: the setup wizard writes them.
      'learner@school.com', 'pass123', 'Test User', '', '', 'learner',
      // The age screen's answer travels with the signup, alongside how it was
      // arrived at. register() still derives isMinor from the DATE rather than
      // trusting a flag from here — `dobSource` is provenance for support and
      // a guardian dispute, and nothing routes on it — and the server
      // re-derives isMinor again on document creation.
      { dob: '1990-01-01', dobSource: 'typed' },
    )
  })
})

describe('Register — a sign-up somebody else left part-way', () => {
  const abandoned = JSON.stringify({
    role: 'learner', dob: '2015-06-03', isMinor: true, accountCreated: true, guardianContact: 'mum@example.com',
  })

  it('starts at the role screen when nobody is signed in', async () => {
    sessionStorage.setItem('zedexams:signup', abandoned)
    setAuth({ authReady: true, currentUser: null })
    mount()
    await waitFor(() => expect(screen.getByText(/first, who is joining/i)).toBeInTheDocument())
    expect(screen.queryByText(/mum@example.com/i)).toBeNull()
    expect(sessionStorage.getItem('zedexams:signup')).toBeNull()
  })

  it('keeps the guardian screen for the learner who is still signed in', async () => {
    sessionStorage.setItem('zedexams:signup', abandoned)
    setAuth({ authReady: true, currentUser: { uid: 'u1' } })
    mount()
    await waitFor(() => expect(screen.queryByText(/first, who is joining/i)).toBeNull())
    expect(sessionStorage.getItem('zedexams:signup')).not.toBeNull()
  })
})

describe('Register — ways back', () => {
  it('the first step has no Back button: the logo opens the front page', () => {
    mount()
    expect(screen.getByRole('link', { name: 'ZedExams home' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('button', { name: /^back/i })).toBeNull()
    expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login')
    // What Android's own Back button opens when nothing is behind the page.
    expect(declaredPageParent()).toBe('/')
  })

  it('the account step goes back to "who is joining", never to the age question', async () => {
    await renderRegister()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.getByText(/first, who is joining/i)).toBeInTheDocument())
    expect(screen.queryByLabelText(/^year$/i)).toBeNull()
  })

  it('the age question and the grown-up step draw no Back of their own', async () => {
    mount()
    pickRole('learner')
    await waitFor(() => expect(screen.getByLabelText(/^day$/i)).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('opens each step at its top, so the question is never half out of sight', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    mount()
    expect(scrollTo).not.toHaveBeenCalled()
    pickRole('learner')
    await waitFor(() => expect(screen.getByLabelText(/^day$/i)).toBeInTheDocument())
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    scrollTo.mockRestore()
  })

  it('once the account exists, a tap on the logo cannot leave the waiting step', async () => {
    sessionStorage.setItem('zedexams:signup', JSON.stringify({
      role: 'learner', dob: '2015-06-03', isMinor: true, accountCreated: true,
    }))
    setAuth({ authReady: true, currentUser: { uid: 'u1' } })
    mount()
    await waitFor(() => expect(screen.getByText(/how can we reach your grown-up/i)).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: 'ZedExams home' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })
})

describe('Register — somebody already signed in with a finished account', () => {
  it('sends a teacher home instead of starting sign-up again', async () => {
    setAuth({ authReady: true, currentUser: { uid: 't1' }, userProfile: { role: 'teacher' } })
    mount()
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true }))
    expect(screen.queryByText(/first, who is joining/i)).toBeNull()
  })

  it('leaves a half-finished sign-up on its screen', async () => {
    sessionStorage.setItem('zedexams:signup', JSON.stringify({
      role: 'learner', dob: '2015-06-03', isMinor: true, accountCreated: true,
    }))
    setAuth({ authReady: true, currentUser: { uid: 'u1' }, userProfile: { role: 'learner' } })
    mount()
    await waitFor(() => expect(screen.queryByText(/first, who is joining/i)).toBeNull())
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('never moves an account this visit is creating', async () => {
    setAuth({ authReady: true, currentUser: null, userProfile: null })
    const view = mount()
    setAuth({ authReady: true, currentUser: { uid: 'new' }, userProfile: { role: 'teacher' } })
    view.rerender(<MemoryRouter initialEntries={['/register']}><Register /></MemoryRouter>)
    expect(screen.getByText(/first, who is joining/i)).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})

describe('Register — a link that says who is joining', () => {
  it('?role=teacher opens the teacher form, and its Back asks who is joining', async () => {
    mount('/register?role=teacher')
    expect(screen.getByRole('button', { name: /create teacher account/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByText(/first, who is joining/i)).toBeInTheDocument()
    // Choosing Learner there stands over the link.
    pickRole('learner')
    expect(await screen.findByText(/when were you born/i)).toBeInTheDocument()
  })
})

describe('Register — a refresh, or a look at the Terms', () => {
  it('keeps the role, the name and the email; never the password or the 18+ tick', async () => {
    const first = mount()
    pickRole('teacher')
    fireEvent.click(await screen.findByLabelText(/18 years or older/i))
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Mrs Banda' } })
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'b@school.zm' } })
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'secret99' } })
    first.unmount()

    mount('/register?step=auth')
    expect(screen.getByRole('button', { name: /create teacher account/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/full name/i)).toHaveValue('Mrs Banda')
    expect(screen.getByLabelText(/email address/i)).toHaveValue('b@school.zm')
    expect(screen.getByLabelText(/^password$/i)).toHaveValue('')
    expect(screen.getByLabelText(/18 years or older/i)).not.toBeChecked()
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('secret99')
  })

  it('does not show the next person what the last one typed', async () => {
    sessionStorage.setItem('zedexams:signup', JSON.stringify({
      role: 'teacher', displayName: 'Mrs Banda', email: 'b@school.zm', accountCreated: true,
    }))
    setAuth({ authReady: true, currentUser: null })
    mount('/register?role=teacher')
    await waitFor(() => expect(screen.getByLabelText(/full name/i)).toHaveValue(''))
    expect(screen.getByLabelText(/email address/i)).toHaveValue('')
  })
})

describe('Register — the grown-up says no while the learner waits', () => {
  it('leaves the guardian screen for sign in, which says why', async () => {
    sessionStorage.setItem('zedexams:signup', JSON.stringify({
      role: 'learner', dob: '2015-06-03', isMinor: true, accountCreated: true, guardianContact: 'mum@example.com',
    }))
    setAuth({ authReady: true, currentUser: { uid: 'u1' } })
    const page = () => <MemoryRouter initialEntries={['/register?step=guardian']}><Register /></MemoryRouter>
    const { rerender } = render(page())
    await waitFor(() => expect(screen.queryByText(/first, who is joining/i)).toBeNull())
    expect(mockNavigate).not.toHaveBeenCalled()
    // AuthContext signs a declined account out and keeps the reason.
    setAuth({ authReady: true, currentUser: null, accountBlocked: 'declined' })
    rerender(page())
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true }))
    expect(sessionStorage.getItem('zedexams:signup')).toBeNull()
  })
})

describe('Register — the page they were on', () => {
  it('keeps ?next= on this device and hands it to sign in', () => {
    mount('/register?next=/papers/p1')
    expect(JSON.parse(localStorage.getItem('zedexams:return-to')).path).toBe('/papers/p1')
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login?next=%2Fpapers%2Fp1')
  })
})

describe('Register — an email that already has an account', () => {
  it('offers sign in and a new password, and hands over the email outside the address', async () => {
    mockRegister.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/email-already-in-use' }))
    await renderRegister()
    fillValidLearner()
    fireEvent.click(screen.getByRole('button', { name: /create free account/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'I forgot my password' }))
    expect(mockNavigate).toHaveBeenCalledWith('/login?reset=1', { state: { email: 'learner@school.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(mockNavigate).toHaveBeenCalledWith('/login', { state: { email: 'learner@school.com' } })
  })
})

describe('Register — a locked birthday', () => {
  it('can be left by a Back to who is joining', async () => {
    localStorage.setItem('zedexams:age-answer', JSON.stringify({ dob: '2014-03-14', dobSource: 'typed', at: Date.now() - 1000 }))
    mount()
    pickRole('learner')
    expect(await screen.findByText(/you already told us this today/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByText(/first, who is joining/i)).toBeInTheDocument()
  })
})

// Signed in with Google on the sign-in page, or left in the middle: the login
// exists, the account does not (AuthContext, profileIssue 'join').
describe('Register — finishing a Google sign-up', () => {
  const finishGoogleSignUp = vi.fn()
  const logout = vi.fn()
  const joining = (over = {}) => setAuth({
    authReady: true, currentUser: { uid: 'g1', email: 'chola@gmail.com', displayName: 'Chola' },
    userProfile: null, profileIssue: 'join', finishGoogleSignUp, logout, ...over,
  })

  it('asks the birthday first, then makes the account with it and shows the grown-up step', async () => {
    finishGoogleSignUp.mockResolvedValue('created')
    mockEnsureUserProfile.mockResolvedValue({ role: 'learner' })
    joining()
    mount('/register?next=/papers/p1')
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    pickRole('learner')
    await answerAge({ day: 14, month: 3, year: 2014 })
    const create = await screen.findByRole('button', { name: 'Create my account' })
    expect(screen.getByText('Step 3 of 4')).toBeInTheDocument() // Google has checked the email
    expect(screen.queryByLabelText(/^password$/i)).toBeNull()
    expect(finishGoogleSignUp).not.toHaveBeenCalled()
    fireEvent.click(create)
    // Google's address may be a grown-up's, so that is asked first.
    fireEvent.click(await screen.findByRole('radio', { name: 'Mine' }))
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }))
    expect(await screen.findByText(/how can we reach your grown-up/i)).toBeInTheDocument()
    expect(finishGoogleSignUp).toHaveBeenCalledWith({
      role: 'learner', onboarding: { dob: '2014-03-14', dobSource: 'typed' },
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('makes no teacher account without the 18+ tick', async () => {
    finishGoogleSignUp.mockResolvedValue('created')
    mockEnsureUserProfile.mockResolvedValue({ role: 'teacher' })
    joining()
    mount('/register?role=teacher')
    fireEvent.click(screen.getByRole('button', { name: 'Create my account' }))
    expect(finishGoogleSignUp).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText(/18 years or older/i))
    fireEvent.click(screen.getByRole('button', { name: 'Create my account' }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true }))
    expect(finishGoogleSignUp).toHaveBeenCalledWith({ role: 'teacher', onboarding: { ageConfirmed18Plus: true } })
  })

  it('a refresh on the last step keeps the answers', () => {
    sessionStorage.setItem('zedexams:signup', JSON.stringify({ role: 'learner', dob: '2014-03-14', dobSource: 'typed', isMinor: true }))
    joining()
    mount('/register?step=auth')
    expect(screen.getByRole('button', { name: 'Create my account' })).toBeInTheDocument()
    expect(screen.getByText('chola@gmail.com')).toBeInTheDocument()
  })

  it('goes home when another tab already made the account', async () => {
    finishGoogleSignUp.mockResolvedValue('exists')
    mockEnsureUserProfile.mockResolvedValue({ role: 'teacher' })
    joining()
    mount('/register?role=teacher')
    fireEvent.click(screen.getByLabelText(/18 years or older/i))
    fireEvent.click(screen.getByRole('button', { name: 'Create my account' }))
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true }))
  })

  it('can be left for another account', async () => {
    joining()
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Use another account' }))
    await waitFor(() => expect(logout).toHaveBeenCalled())
  })

  it('shows neither set of buttons until it knows', () => {
    joining({ profileIssue: null })
    mount('/register?role=teacher')
    expect(screen.queryByRole('button', { name: /google|create/i })).toBeNull()
  })
})
