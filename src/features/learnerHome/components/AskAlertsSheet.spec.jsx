/**
 * AskAlertsSheet — the one question Home asks about reminders in the Android
 * app: when it opens, that the phone is asked only after "Turn on", each of the
 * phone's answers, and that it never comes back.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

let mockNative = true
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => mockNative, nativePlugin: () => null, siteOrigin: () => 'https://zedexams.com' }))
const mockAuth = { currentUser: { uid: 'l1' }, userProfile: null }
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }))
vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))
vi.mock('../../../hooks/useTeacherUsage', () => ({ useTeacherUsage: () => ({ data: null, loading: false, error: null }), TOOL_TO_FEATURE: {} }))
const mockPush = { permission: 'default', answer: 'granted' }
const mockRequest = vi.fn(async () => mockPush.answer)
vi.mock('../../../services/notifications/fcm', () => ({
  isPushSupported: async () => true,
  pushPermission: async () => mockPush.permission,
  refreshTokenIfGranted: vi.fn(),
  requestPushPermission: (...args) => mockRequest(...args),
}))
let mockRing = false
vi.mock('../../studyTimetable', () => ({ ringWasOffered: () => mockRing }))

import AskAlertsSheet from './AskAlertsSheet'
import { ToastProvider } from '../../../shared/components/Toast'
import { interruptionBudget } from '../../../services/entitlements'
import { holdPopupTurn } from '../../../shared/utils/popupsWaiting'
import { CONSENT_ACCEPTED, setConsent } from '../../../utils/analyticsConsent'

const learner = (extra = {}) => ({ role: 'learner', isMinor: true, grade: '7', guardian: { consentStatus: 'granted' }, ...extra })
const calm = { studiedTwoDays: true, fresh: true, streakNote: false }

const ui = (props) => <ToastProvider><AskAlertsSheet {...calm} {...props} /></ToastProvider>
const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
async function show(props) {
  const view = render(ui(props))
  await wait(0) // the phone answers
  await wait(8000)
  return view
}
const sheet = () => screen.queryByRole('dialog')
const tap = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  setConsent(CONSENT_ACCEPTED)
  interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
  mockNative = true
  mockRing = false
  mockAuth.currentUser = { uid: 'l1' }
  mockAuth.userProfile = learner()
  mockPush.permission = 'default'
  mockPush.answer = 'granted'
  mockRequest.mockClear()
})
afterEach(() => { vi.useRealTimers() })

describe('AskAlertsSheet', () => {
  it('says what comes and where to change it, and does not ask the phone yet', async () => {
    await show()
    expect(sheet()).toHaveAccessibleName('Shall I remind you?')
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'About 4 in the afternoon If you studied yesterday and not yet today',
      'Sundays Time to revise, in a week when you have studied',
      'Spelling Bee When a learner challenges you, and when the result is in',
    ])
    expect(sheet()).toHaveTextContent('Hi, I’m Blop!')
    expect(sheet().querySelector('svg.blop-peek')).toHaveAttribute('aria-hidden', 'true')
    // The same words on a phone and on a tablet.
    expect(sheet()).not.toHaveTextContent(/phone|tablet/i)
    expect(sheet()).toHaveTextContent('Settings, under Notifications')
    expect(mockRequest).not.toHaveBeenCalled()
  })

  it('Turn on, and the phone says yes: the token goes through the usual path', async () => {
    await show()
    await tap('Turn on')
    expect(mockRequest).toHaveBeenCalledExactlyOnceWith('l1')
    expect(sheet()).toBeNull()
    expect(screen.getByText('Reminders are on.')).toBeInTheDocument()
  })

  it.each([
    ['denied', 'Reminders are off', 'open Settings, then Notifications'],
    ['default', 'Reminders are off', 'open Settings, then Notifications'],
    ['error', 'Nearly done', 'try again the next time you open ZedExams'],
  ])('Turn on, and the answer is %s: says so once, calmly', async (answer, title, words) => {
    mockPush.answer = answer
    await show()
    await tap('Turn on')
    expect(sheet()).toHaveAccessibleName(title)
    expect(sheet()).toHaveTextContent(words)
    expect(sheet().querySelector('svg.blop-peek')).toBeNull()
    await tap('OK')
    expect(sheet()).toBeNull()
  })

  it('cannot be closed while the phone is asking', async () => {
    let answer
    mockRequest.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    await show()
    await tap('Turn on')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(sheet()).toBeInTheDocument()
    await act(async () => { answer('granted') })
    expect(sheet()).toBeNull()
  })

  it('Not now, or closing the app on it: never again for this account on this phone', async () => {
    const first = await show()
    await tap('Not now')
    expect(sheet()).toBeNull()
    expect(mockRequest).not.toHaveBeenCalled()
    first.unmount()
    interruptionBudget.__reset({ appOpenAt: Date.now() - 60_000 })
    await show()
    expect(sheet()).toBeNull()
  })

  it('another child on the same phone is asked for themselves', async () => {
    const first = await show()
    first.unmount()
    mockAuth.currentUser = { uid: 'l2' }
    await show()
    expect(sheet()).toBeInTheDocument()
  })

  it('stays open while Home reads its numbers again', async () => {
    const { rerender } = await show()
    rerender(ui({ studiedTwoDays: false, fresh: false }))
    expect(sheet()).toBeInTheDocument()
  })

  it.each([
    ['the website', () => { mockNative = false }],
    ['one day of study', null, { studiedTwoDays: false }],
    ['already allowed', () => { mockPush.permission = 'granted' }],
    ['refused for good', () => { mockPush.permission = 'denied' }],
    ['waiting for a guardian', () => { mockAuth.userProfile = learner({ guardian: { consentStatus: 'pending' } }) }],
    ['switched off in Settings', () => { mockAuth.userProfile = learner({ notificationPrefs: { channels: { push: false } } }) }],
    ['the copy kept on the phone', null, { fresh: false }],
    ['the streak note', null, { streakNote: true }],
    ['My timetable asked on this visit', () => { mockRing = true }],
    ['just after another pop-up was closed', () => { interruptionBudget.recordDismissal('plan-ending') }],
  ])('is not shown: %s', async (_name, arrange, props) => {
    arrange?.()
    await show(props)
    expect(sheet()).toBeNull()
  })

  it('lets a plan pop-up that is due go first, then takes its turn', async () => {
    const done = holdPopupTurn('plan-ending')
    await show()
    expect(sheet()).toBeNull()
    done()
    await wait(3000)
    expect(sheet()).toBeInTheDocument()
  })

  it('waits for a toast to leave', async () => {
    const toast = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'zx-toast' }))
    await show()
    expect(sheet()).toBeNull()
    toast.remove()
    await wait(3000)
    expect(sheet()).toBeInTheDocument()
  })
})
