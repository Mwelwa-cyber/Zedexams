/** /notes/lessons/:id — who gets in, the lesson itself hands off, and the way out. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

let canAccessFullContent = true
const user = { uid: 'u1' } // the same object at every draw, as signed in
const forgetVoices = vi.fn()
const played = []

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: user, canAccessFullContent }) }))
vi.mock('../../../services/entitlements', () => ({ useActivity: () => {} }))
vi.mock('../../../utils/clientErrorReporting', () => ({ reportClientError: vi.fn() }))
vi.mock('../../../utils/soundEffects.js', () => ({ isMuted: () => false, playCue: vi.fn(), toggleMute: vi.fn(), unlockOnFirstTap: vi.fn() }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../studyTimetable', async () => ({ setOnceReminder: (await vi.importActual('../../studyTimetable/lib/onceReminder.js')).setOnceReminder }))
// The friends' drawings are tested where they live.
vi.mock('../player/friend.js', () => ({
  FRIEND_NAMES: { blop: 'Blop', puff: 'Puff', zing: 'Zing' },
  getZingReady: vi.fn(),
  friendIn: () => ({ show: vi.fn(), talk: vi.fn(), pause: vi.fn(), carryOn: vi.fn(), leave: vi.fn() }),
}))
vi.mock('../../../services/friendVoices', () => ({
  forgetVoices: () => forgetVoices(),
  createVoices: () => ({ bring: vi.fn(), ready: () => Promise.resolve(), find: (who, key) => ({ url: () => `${who}/${key}`, coming: false, mouth: 'aa' }), destroy: vi.fn() }),
}))

const { markMet } = await import('../lib/progressStore')
const { default: GuidedLessonPage } = await import('./GuidedLessonPage')

const Where = () => { const { pathname, search } = useLocation(); return <p data-testid="where">{pathname + search}</p> }
const open = (id = 'verbs') => render(
  <MemoryRouter initialEntries={[`/notes/lessons/${id}`]}>
    <Where />
    <Routes>
      <Route path="/notes" element={<p>The Lessons tab</p>} />
      <Route path="/notes/lessons/:lessonId" element={<GuidedLessonPage />} />
    </Routes>
  </MemoryRouter>,
)
const press = async (name) => fireEvent.click(await screen.findByRole('button', { name }))

beforeEach(() => {
  canAccessFullContent = true
  played.length = 0
  forgetVoices.mockClear()
  window.localStorage.clear()
  window.scrollTo = vi.fn()
  // A recording that ends at once.
  vi.stubGlobal('Audio', class {
    currentTime = 0
    play() { played.push(this.src); setTimeout(() => { this.onplaying?.(); this.onended?.() }, 5); return Promise.resolve() }
    pause() {}
    removeAttribute() {}
  })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('GuidedLessonPage', () => {
  it('sends a learner without a plan, and a lesson that does not exist, to the Lessons tab', () => {
    canAccessFullContent = false
    const { unmount } = open()
    expect(screen.getByTestId('where')).toHaveTextContent('/notes?tab=lessons')
    expect(forgetVoices).toHaveBeenCalled()
    unmount()
    canAccessFullContent = true
    open('nothing')
    expect(screen.getByTestId('where')).toHaveTextContent('/notes?tab=lessons')
  })

  it('introduces the friends once, then goes on by itself until a child has to answer', async () => {
    open()
    await press('Say hello')
    expect(await screen.findByRole('heading', { name: 'What do you think a verb is?' }, { timeout: 14000 })).toBeInTheDocument()
    expect(played.slice(0, 3)).toEqual(['blop/hi im blop', 'puff/hello im puff', 'zing/hey im zing'])
    await new Promise((done) => { setTimeout(done, 1500) })
    expect(screen.getByRole('heading', { name: 'What do you think a verb is?' })).toBeInTheDocument()
  }, 20000)

  it('asks before it leaves, and keeps the place', async () => {
    markMet('u1')
    const { unmount, container } = open()
    await waitFor(() => expect(container.querySelector('[data-screen="lesson"]')).not.toBeNull(), { timeout: 12000 })
    fireEvent.click(await screen.findByRole('button', { name: 'An action word' }, { timeout: 8000 }))
    fireEvent.click(container.querySelector('.gl-next'))
    expect(await screen.findByRole('button', { name: 'jump' })).toBeInTheDocument()
    await press('Leave the lesson')
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Leave the lesson?' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await press('Leave the lesson')
    await press('Leave')
    expect(await screen.findByText('The Lessons tab')).toBeInTheDocument()
    unmount()
    open()
    expect(await screen.findByText('Welcome back! I kept your place in stage 1.')).toBeInTheDocument()
  }, 30000)
})
