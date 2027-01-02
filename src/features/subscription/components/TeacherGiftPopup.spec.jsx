/**
 * TeacherGiftPopup — a teacher is told once about each gift, in the right words,
 * and never over work (owner request, 2027-01-02).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ profile: {}, save: vi.fn(() => Promise.resolve()), navigate: vi.fn() }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 't1' }, userProfile: h.profile }) }))
vi.mock('../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: () => ({ data: null, loading: false, error: null }),
  TOOL_TO_FEATURE: { lesson_plan: 'plans' },
}))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../lib/giftSeen', () => ({ saveGiftsSeen: h.save }))
vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => h.navigate }))

import { interruptionBudget } from '../../../services/entitlements'
import { popupIsWaiting } from '../../../shared/utils/popupsWaiting'
import TeacherGiftPopup from './TeacherGiftPopup'

const news = (...rows) => ({
  left: {}, madeAt: {}, news: rows.map(([tool, count, atMs]) => ({ id: `gift-${atMs}`, tool, count, atMs, from: 'admin' })),
})
const show = (path = '/teacher') => render(
  <MemoryRouter initialEntries={[path]}>
    <input aria-label="topic" />
    <TeacherGiftPopup />
  </MemoryRouter>,
)
const later = (ms) => act(() => { vi.advanceTimersByTime(ms) })
const popup = () => screen.queryByRole('dialog')

beforeEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  localStorage.clear()
  // A first visit on this phone, a minute after it opened.
  interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
  h.profile = { role: 'teacher', teacherPlan: 'pro', teacherGifts: news(['scheme_of_work', 3, 1000]) }
})

describe('TeacherGiftPopup', () => {
  it('names the gift, and Later closes it for good', async () => {
    show()
    expect(popup()).toHaveAccessibleName('A gift from ZedExams')
    expect(screen.getByText('3 schemes of work')).toBeInTheDocument()
    expect(screen.getByText(/own papers are used first/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    expect(popup()).toBeNull()
    expect(h.save).toHaveBeenCalledWith('t1', 1000)
    expect(popupIsWaiting()).toBe(false)
  })

  it('opens the studio from its main button', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Make a scheme of work' }))
    expect(h.navigate).toHaveBeenCalledWith('/teacher/generate/scheme-of-work')
    expect(h.save).toHaveBeenCalledWith('t1', 1000)
    expect(popup()).toBeNull()
  })

  it('tells several new gifts at once and leaves out what was seen', () => {
    h.profile = { ...h.profile, teacherGiftsSeenAt: 1000, teacherGifts: news(['scheme_of_work', 3, 1000], ['lesson_plan', 1, 2000], ['sba_task', 2, 3000]) }
    show()
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1 lesson plan', '2 SBA tasks'])
  })

  it('says how long downloads stay open to a teacher with no plan', () => {
    h.profile = { ...h.profile, teacherPlan: 'free' }
    show()
    expect(screen.getByText(/download it for 7 days after you make it/)).toBeInTheDocument()
  })

  it('shows nothing when every gift was seen, or away from the teacher side', () => {
    show('/pricing').unmount()
    expect(popup()).toBeNull()
    h.profile = { ...h.profile, teacherGiftsSeenAt: 1000 }
    show()
    expect(popup()).toBeNull()
  })

  it('waits for the first seconds and while the AI writes, and never covers typing', async () => {
    vi.useFakeTimers()
    interruptionBudget.__reset({ appOpenAt: Date.now() })
    const done = interruptionBudget.pushContext('ai_generating')
    const view = show()
    expect(popup()).toBeNull()
    later(20_000)
    expect(popup()).toBeNull()
    act(() => { done() })
    later(6_000)
    expect(popup()).not.toBeNull()
    view.unmount()

    interruptionBudget.__reset({ appOpenAt: Date.now() })
    show()
    act(() => { screen.getByLabelText('topic').dispatchEvent(new Event('input', { bubbles: true })) })
    later(60_000)
    expect(popup()).toBeNull()
    expect(popupIsWaiting()).toBe(true)
  })
})
