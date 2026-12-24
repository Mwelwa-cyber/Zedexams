import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

let auth = {}
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))
let native = false
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => native }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: ({ noIndex }) => (noIndex ? <i data-testid="noindex" /> : null) }))
vi.mock('../../subscription', () => ({ UpgradeModal: ({ planIds }) => <div role="dialog">checkout {planIds.join()}</div> }))

vi.mock('../../../utils/referrals', () => ({ captureReferralFromUrl: vi.fn() }))

import GradePackLanding from './GradePackLanding'

function show(slug, next = {}) {
  auth = { currentUser: null, userProfile: null, isAdmin: false, ...next }
  return render(<MemoryRouter><GradePackLanding gradeSlug={slug} /></MemoryRouter>)
}
const as = (userProfile, extra) => ({ currentUser: { uid: 'u1' }, userProfile, ...extra })
const buyButtons = () => screen.queryAllByRole('button', { name: /Get Premium|Add 30 days/ })

beforeEach(() => { native = false })

describe('/grade-7', () => {
  it('sells a teacher nothing and points at the teacher plans', () => {
    show('7', as({ role: 'teacher' }))
    expect(screen.getByText('You are signed in as a teacher.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See teacher plans' })).toHaveAttribute('href', '/teacher/subscription')
    expect(buyButtons()).toHaveLength(0)
  })

  it('gives an admin no buy button', () => {
    show('7', as({ role: 'admin' }, { isAdmin: true }))
    expect(buyButtons()).toHaveLength(0)
    expect(screen.queryByRole('link', { name: 'See teacher plans' })).toBeNull()
  })

  it('tells a learner on Premium when it ends and offers more days', async () => {
    const ends = new Date(Date.now() + 10 * 86400000)
    show('7', as({ role: 'learner', isPremium: true, premium: true, subscriptionStatus: 'active', subscriptionPlan: 'monthly', subscriptionExpiry: ends }))
    const day = ends.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    expect(screen.getByText(`You have Premium until ${day}.`)).toBeInTheDocument()
    expect(screen.queryByText(/free day/)).toBeNull()
    const [add] = screen.getAllByRole('button', { name: 'Add 30 days · K50' })
    await userEvent.click(add)
    expect(await screen.findByRole('dialog')).toHaveTextContent('checkout monthly')
  })

  it('offers a visitor the plan, a free paper and the free day', () => {
    show('7')
    expect(buyButtons().length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Try a past paper free' })).toHaveAttribute('href', '/papers')
    expect(screen.getByText('You can also try one free day first.')).toBeInTheDocument()
  })

  it('does not tick a subject that has no notes', () => {
    show('7')
    expect(screen.getByText('✓ Mathematics')).toBeInTheDocument()
    expect(screen.queryByText(/✓ Home Economics/)).toBeNull()
    expect(screen.getAllByText('past papers now, notes coming')).toHaveLength(2)
  })

  it('prints no Kwacha in the Android app, whoever is signed in', () => {
    native = true
    for (const next of [{}, as({ role: 'teacher' }), as({ role: 'learner' })]) {
      const { unmount } = show('7', next)
      expect(document.body.textContent).not.toMatch(/K\s?\d/)
      unmount()
    }
  })
})

describe('/grade-12', () => {
  it('uses the support WhatsApp number, links the papers and stays out of search', () => {
    show('12')
    expect(screen.getByRole('link', { name: /Tell me on WhatsApp/ }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/260977740465\?/)
    expect(screen.getByRole('link', { name: 'See our past papers' })).toHaveAttribute('href', '/papers')
    expect(screen.getByTestId('noindex')).toBeInTheDocument()
  })
})
