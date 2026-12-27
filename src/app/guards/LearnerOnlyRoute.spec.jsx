/**
 * LearnerOnlyRoute — the boundary between the two portals.
 *
 * The load-bearing assertion is not "the card appears" but that the learner
 * children NEVER render for a teacher: a guard that draws the page and then
 * covers it has already fetched the learner's content and shown a flash of it.
 * So every blocked case asserts the child is absent, not just that the card is
 * present.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))

import { useAuth } from '../../contexts/AuthContext'
import LearnerOnlyRoute from './LearnerOnlyRoute'

const CHILD = 'learner-content'

function setAuth(overrides = {}) {
  useAuth.mockReturnValue({
    userProfile: null,
    loading: false,
    // Default to "Firebase has spoken" — the cases that need the opposite say
    // so explicitly, and there is a test below for each.
    authReady: true,
    isAdmin: false,
    isLearner: false,
    isTeacher: false,
    canAccessLearnerPortal: false,
    ...overrides,
  })
}

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>
}

// /quizzes/all has no teacher page of the same kind, so it keeps the card.
function renderGuard(path = '/quizzes/all') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <LearnerOnlyRoute><div>{CHILD}</div></LearnerOnlyRoute>
    </MemoryRouter>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('LearnerOnlyRoute', () => {
  it('blocks a teacher without rendering any learner content', () => {
    setAuth({ userProfile: { role: 'teacher' }, isTeacher: true })
    renderGuard()

    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
    expect(screen.getByText(/teacher accounts stay in the teacher portal/i)).toBeInTheDocument()
  })

  it('blocks a teacher who also has learner-portal access on their plan', () => {
    setAuth({ userProfile: { role: 'teacher' }, isTeacher: true, canAccessLearnerPortal: true })
    renderGuard()

    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
  })

  it.each([
    ['/dashboard', '/teacher'],
    ['/dashboard-preview', '/teacher'],
    ['/school-calendar', '/teacher/calendar'],
    ['/notifications', '/teacher'],
  ])('sends a teacher at %s to %s', (from, to) => {
    setAuth({ userProfile: { role: 'teacher' }, isTeacher: true })
    // The guard sits on the learner route only, so mount it for that path.
    render(
      <MemoryRouter initialEntries={[from]}>
        <Where />
        <Routes>
          <Route path={from} element={<LearnerOnlyRoute><div>{CHILD}</div></LearnerOnlyRoute>} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('where').textContent).toBe(to)
    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
    expect(screen.queryByText(/teacher accounts stay/i)).not.toBeInTheDocument()
  })

  it('keeps a teacher who opens a learner note on the card: notes have no teacher page', () => {
    setAuth({ userProfile: { role: 'teacher' }, isTeacher: true })
    renderGuard('/notes')
    expect(screen.getByTestId('where')).toHaveTextContent('/notes')
    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
    expect(screen.getByText(/teacher accounts stay in the teacher portal/i)).toBeInTheDocument()
  })

  it('leaves a learner on the learner page', () => {
    setAuth({ userProfile: { role: 'learner' }, isLearner: true })
    renderGuard('/notes')
    expect(screen.getByTestId('where')).toHaveTextContent('/notes')
    expect(screen.getByText(CHILD)).toBeInTheDocument()
  })

  it('sends the teacher back to the teacher portal, and nowhere that bounces again', () => {
    setAuth({ userProfile: { role: 'teacher' }, isTeacher: true })
    renderGuard()

    screen.getByRole('button', { name: /back to teacher portal/i }).click()

    expect(mockNavigate).toHaveBeenCalledWith('/teacher')
    // /teacher is a teacher route, so the next guard has no reason to move
    // them — the escape hatch cannot loop back here.
    expect(mockNavigate).toHaveBeenCalledTimes(1)
  })

  it('renders nothing while the profile is still loading', () => {
    // A teacher whose profile has not arrived must not see the page for a
    // frame — this is the flash-of-learner-content case, and it is why the
    // guard waits on userProfile rather than only on `loading`.
    setAuth({ loading: true })
    renderGuard()
    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()

    setAuth({ loading: false, userProfile: null })
    renderGuard()
    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
  })

  it('shows no verdict at all before Firebase has emitted', () => {
    // Every role flag this guard reads is derived from a profile that cannot
    // exist yet, so all of them are false while auth is unresolved — which
    // reads identically to "a teacher". Without an `authReady` gate a learner
    // cold-loading their own dashboard would be told teacher accounts stay in
    // the teacher portal.
    setAuth({ loading: false, authReady: false, userProfile: null })
    renderGuard()
    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
    expect(screen.queryByText(/teacher accounts stay/i)).not.toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('lets learners and admins through unchanged', () => {
    setAuth({ userProfile: { role: 'learner' }, isLearner: true })
    renderGuard()
    expect(screen.getByText(CHILD)).toBeInTheDocument()

    vi.clearAllMocks()
    setAuth({ userProfile: { role: 'admin' }, isAdmin: true })
    renderGuard()
    expect(screen.getAllByText(CHILD).length).toBeGreaterThan(0)
  })

  it('lets a non-teacher with learner-portal access through (e.g. a parent on a plan)', () => {
    setAuth({ userProfile: { role: 'parent' }, canAccessLearnerPortal: true })
    renderGuard()
    expect(screen.getByText(CHILD)).toBeInTheDocument()
  })

  // ── The blocked account is told the truth about ITSELF ─────────────
  // The parent portal is retired, so a blocked parent gets the generic card —
  // never the teacher wording and never a button to a family portal.
  it('gives a blocked parent the generic card, not the teacher or family one', () => {
    setAuth({ userProfile: { role: 'parent' } })
    renderGuard()

    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
    expect(screen.queryByText(/teacher accounts stay in the teacher portal/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /family portal/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /go to your account/i })).toBeInTheDocument()
  })

  it('gives a role it does not recognise a way out that actually terminates', () => {
    setAuth({ userProfile: { role: 'nonsense' } })
    renderGuard()

    expect(screen.queryByText(CHILD)).not.toBeInTheDocument()
    screen.getByRole('button', { name: /go to your account/i }).click()

    // This used to expect '/', on the reasoning that '/' is not a learner
    // route. True, and not enough: '/' renders nothing of its own —
    // RootRedirect resolves it BY ROLE, and the landing path for a role
    // nobody recognises is /dashboard, which is learner-only, which is this
    // card again. The way out looped one hop further than the old assertion
    // could see.
    //
    // '/profile' terminates: ProtectedRoute-only, no role re-resolution.
    expect(mockNavigate).toHaveBeenCalledWith('/profile')
  })

  it("treats the legacy 'student' role as a learner", () => {
    // The role branch, not the premium branch. This is the account that was
    // locked out: getRoleLandingPath called it a learner and sent it to
    // /dashboard, this guard did not and refused the page. Both now read
    // LEARNER_ROLES, so `isLearner` arrives true and the children render —
    // which also puts the account back under LearnerGradeGate, where a
    // premium one was previously skipping the rollout gate entirely.
    setAuth({ userProfile: { role: 'student', grade: 7 }, isLearner: true })
    renderGuard()

    expect(screen.getByText(CHILD)).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})
