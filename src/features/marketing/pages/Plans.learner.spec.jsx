/**
 * /pricing — the learner half.
 *
 * The page shipped as three teacher tiers and nothing else, so a learner (or
 * the parent paying for one) who followed a "see plans" link found Free / Pro /
 * Max and no way to buy the thing they came for. These pin the two properties
 * that make the new section correct rather than merely present: the prices are
 * the LADDER's (not literals typed onto a marketing page), and the CTA does
 * not become a second checkout entry point that could put a price in front of
 * a minor.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const navigate = vi.fn()
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual('react-router-dom')),
  useNavigate: () => navigate,
}))

let mockAuth = { currentUser: null, isTeacher: false }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))

let mockNative = false
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => mockNative }))

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import Plans from './Plans'
import { getPlan } from '../../../config/plans'
import { readSignupPlan } from '../../../utils/signupPlan'
import { PLAN_LIMITS } from '../../../engines/payment-engine/teacherPlans'

function renderPage() {
  return render(
    <MemoryRouter>
      <Plans />
    </MemoryRouter>
  )
}

/** The "For learners" section, located by its heading rather than a test id. */
function learnerSection() {
  return screen.getByRole('heading', { name: /Studying for an exam/i }).closest('section')
}

beforeEach(() => {
  navigate.mockClear()
  mockAuth = { currentUser: null, isTeacher: false, userProfile: null }
  mockNative = false
})

describe('/pricing — learner plans', () => {
  it('offers the day pass, weekly and monthly rungs', () => {
    renderPage()
    const section = learnerSection()
    expect(within(section).getByText('Day pass')).toBeInTheDocument()
    expect(within(section).getByText('Weekly')).toBeInTheDocument()
    expect(within(section).getByText('Monthly')).toBeInTheDocument()
  })

  it('prices the day pass at K7 from the ladder and opens the checkout on it', async () => {
    expect(getPlan('day').price).toBe(7)
    mockAuth = { currentUser: { uid: 'u1' }, isTeacher: false, userProfile: { role: 'learner', isMinor: false } }
    renderPage()
    const section = learnerSection()
    expect(within(section).getByText(String(getPlan('day').price))).toBeInTheDocument()
    await userEvent.click(within(section).getByRole('button', { name: /Get Day pass/i }))
    expect(navigate).toHaveBeenCalledWith('/my-subscription', { state: { planId: 'day_pass' } })
  })

  it('leaves the web-only day pass off the Android build', () => {
    mockNative = true
    renderPage()
    expect(within(learnerSection()).queryByText('Day pass')).not.toBeInTheDocument()
  })

  it('prints the prices the ladder declares, not hard-coded ones', () => {
    renderPage()
    const section = learnerSection()
    // K15/week and K50/month — read from src/config/plans.js so this test
    // fails if the page and the checkout catalogue ever disagree.
    expect(getPlan('week').price).toBe(15)
    expect(getPlan('month').price).toBe(50)
    expect(within(section).getByText(String(getPlan('week').price))).toBeInTheDocument()
    expect(within(section).getByText(String(getPlan('month').price))).toBeInTheDocument()
    expect(within(section).getByText('/week')).toBeInTheDocument()
    expect(within(section).getByText('/month')).toBeInTheDocument()
  })

  it('sends a signed-out visitor to register rather than to a checkout', async () => {
    renderPage()
    await userEvent.click(within(learnerSection()).getByRole('button', { name: /Get Weekly/i }))
    expect(navigate).toHaveBeenCalledWith('/register?intent=upgrade&tier=learner')
    // The chosen plan waits for the new account (SignupPlanReturn).
    expect(readSignupPlan()).toEqual({ role: 'learner', planId: 'weekly' })
  })

  it('signs a visitor who picked Pro up as a teacher, keeping the plan', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: /^Go Pro$/ }))
    expect(navigate).toHaveBeenCalledWith('/register?role=teacher&intent=upgrade&tier=pro')
    expect(readSignupPlan()).toEqual({ role: 'teacher', planId: 'pro_monthly' })
    await userEvent.click(screen.getAllByRole('button', { name: /annual|year/i })[0])
    await userEvent.click(screen.getByRole('button', { name: /^Go Pro$/ }))
    expect(readSignupPlan()).toEqual({ role: 'teacher', planId: 'pro_yearly' })
  })

  it('hands a signed-in ADULT learner to /my-subscription, never to an inline price modal', async () => {
    // `isMinor: false` is load-bearing, not decoration. The page now gates on
    // resolveAgeBand. The guardian notice is gone; this case is kept for the
    // adult learner, whose chosen rung (Monthly here) travels to the checkout.
    mockAuth = { currentUser: { uid: 'u1' }, isTeacher: false, userProfile: { role: 'learner', isMinor: false } }
    renderPage()
    await userEvent.click(within(learnerSection()).getByRole('button', { name: /Get Monthly/i }))
    expect(navigate).toHaveBeenCalledWith('/my-subscription', { state: { planId: 'monthly' } })
    expect(screen.queryByText(/Unlock Premium Learning/i)).not.toBeInTheDocument()
  })

  it('keeps ZMW figures off the Android build (Play policy)', () => {
    // The learner rungs are real Play products (learner_premium_weekly /
    // _monthly), so Play's own sheet shows the authoritative localized price.
    mockNative = true
    renderPage()
    const section = learnerSection()
    expect(within(section).getAllByText(/Via Google Play/i).length).toBe(2)
    expect(within(section).queryByText(String(getPlan('week').price))).not.toBeInTheDocument()
  })

  it('still shows the teacher tiers', () => {
    renderPage()
    // "Pro"/"Max" appear on the plan card AND in the comparison table header,
    // so assert on the CTA buttons, which only the cards render.
    expect(screen.getByRole('button', { name: /^Go Pro$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Go Max$/ })).toBeInTheDocument()
  })

  it('states ONE free lesson-plan allowance, the one the server meters', () => {
    // The card once said 8, the comparison table said 2, and the server
    // enforced 8. Both now read PLAN_LIMITS, which mirrors the server.
    const free = PLAN_LIMITS.free.lesson_plan
    expect(free).toBe(2)
    renderPage()
    expect(document.body.textContent).toContain(`${free} lesson plans / month`)
    const row = screen.getByText('Lesson plans').closest('tr')
    expect(within(row).getAllByRole('cell')[1].textContent).toBe(String(free))
    expect(document.body.textContent).not.toMatch(/\b8\s*lesson plans/)
  })

  it('scopes the comparison table to the teacher plans now that the page is shared', () => {
    renderPage()
    expect(screen.getByText(/The Free, Pro and Max teacher plans\./)).toBeInTheDocument()
  })

  it('talks to a signed-in learner, with nothing meant for a teacher or a visitor', () => {
    mockAuth = { currentUser: { uid: 'u1' }, isTeacher: false, userProfile: { role: 'learner', isMinor: true } }
    for (const native of [false, true]) {
      mockNative = native
      const { unmount } = renderPage()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Open everything for your grade.')
      expect(document.body.textContent).not.toMatch(/classroom|lesson plan|teacher|AI compute|schemes of work/i)
      expect(screen.queryByRole('button', { name: /annual/i })).toBeNull()
      expect(screen.queryByRole('table')).toBeNull()
      expect(screen.queryByText('Get started')).toBeNull()
      expect(screen.getByRole('button', { name: 'Back to Home' })).toBeInTheDocument()
      unmount()
    }
  })

  it('sells nothing to a learner whose grade is not open, on the web or in the app', () => {
    mockAuth = { currentUser: { uid: 'u1' }, isTeacher: false, userProfile: { role: 'learner', grade: 5, isMinor: true } }
    for (const native of [false, true]) {
      mockNative = native
      const { unmount } = renderPage()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grade 5 is not open yet.')
      expect(screen.getByRole('link', { name: 'Open the past papers' })).toHaveAttribute('href', '/papers?grade=7')
      expect(screen.queryByRole('button', { name: /^Get / })).toBeNull()
      expect(document.body.textContent).not.toMatch(/for your grade|free trial|Every note|quiz and game|We accept/i)
      unmount()
    }
  })

  it('gives a visitor a switch to the learner or the teacher plans', async () => {
    const scrolled = []
    window.HTMLElement.prototype.scrollIntoView = function scroll() { scrolled.push(this) }
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Learner plans' }))
    await userEvent.click(screen.getByRole('button', { name: 'Teacher plans' }))
    expect(scrolled[0]).toBe(learnerSection())
    expect(scrolled[1]).toContainElement(screen.getByRole('button', { name: /annual/i }))
    delete window.HTMLElement.prototype.scrollIntoView
  })

  it('never offers a card payment, which the checkout does not have', () => {
    renderPage()
    expect(document.body.textContent).not.toMatch(/MoMo[^.]{0,20}card/i)
    expect(screen.queryByText('Card')).toBeNull()
  })
})

describe('/pricing — who each part is for', () => {
  it('sells a teacher no learner plan', () => {
    mockAuth = { currentUser: { uid: 't1' }, isTeacher: true, userProfile: { role: 'teacher' } }
    renderPage()
    const section = learnerSection()
    expect(within(section).queryByRole('button', { name: /^Get / })).toBeNull()
    expect(within(section).getAllByText('Learners buy this from their own account.')).toHaveLength(3)
  })

  it('signs a visitor who picks the teacher Free plan up as a teacher', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Start free' }))
    expect(navigate).toHaveBeenCalledWith('/register?role=teacher')
  })

  it('answers a visitor for teachers and for learners', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'For teachers' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'For learners and parents' })).toBeInTheDocument()
    expect(screen.getByText('Will it take money again by itself?')).toBeInTheDocument()
  })

  it('says which studios Free leaves out, from the plan catalogue', () => {
    renderPage()
    const freeCell = (name) => screen.getByRole('cell', { name }).closest('tr').children[1].textContent
    for (const name of ['Weekly Forecast', 'Record of Work', 'Class Timetable', 'Mark Schedule', 'SBA']) {
      expect(freeCell(name)).toBe('—')
    }
    expect(freeCell('Class Register')).toBe('✓')
    expect(PLAN_LIMITS.free.sba_task).toBe(0)
  })
})
