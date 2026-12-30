/**
 * SlotReminders in the Android app: the phone's own ringing reminders follow
 * the timetable and the learner's choice. Ringing on → the list is handed to
 * the phone; ringing off → it is taken off; a tap on a ringing reminder opens
 * its topic or subject, for the learner it belongs to. On the website nothing is handed over.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
const LEARNER_AUTH = { currentUser: { uid: 'u1' }, userProfile: { grade: '7' }, isLearner: true, authReady: true, loading: false }
const auth = { value: LEARNER_AUTH }
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => auth.value,
}))
let slotTopic = ''
let slotRead = null
vi.mock('../lib/studyTimetableService', () => ({
  loadStudyTimetable: () => (slotRead ? slotRead() : Promise.resolve({
    slots: [{ id: 's1', subject: 'mathematics', topic: slotTopic, start: 960, len: 45, days: [0, 3] }],
    busy: [],
  })),
}))
const readNotes = vi.fn(() => Promise.resolve([{ id: 'n1', title: '2.1 Decimals', subject: 'Mathematics' }]))
vi.mock('../../../utils/topicQuizCatalog.js', () => ({
  getTopicCatalog: () => Promise.resolve({ grades: [] }),
  getGradeNoteTitles: () => readNotes(),
}))

const runtime = { native: true, plugin: null }
vi.mock('../../../utils/runtime.js', () => ({
  isNativePlatform: () => runtime.native,
  nativePlugin: (name) => (runtime.native ? { ZedStudyReminders: runtime.plugin, ZedStudyWidget: runtime.widget }[name] || null : null),
}))

import SlotReminders from './SlotReminders'
import { interruptionBudget } from '../../../services/entitlements/interruptionBudget'
import { resetPhoneRingForTests } from '../lib/phoneRing'
import { onTapToOpen } from '../../../shared/utils/outsideTap'
import { announceTimetableChange, writeReminderPrefs } from '../lib/reminderPrefs'
import { saveStudyWidget } from '../../../utils/studyWidgetBridge'
import { ONCE_REMINDER_KEY } from '../lib/onceReminder'

// Thursday 17 December 2026, 10:00 in Lusaka: no slot is due.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-17T10:00:00+02:00'))

let tapListener = null
function fakePlugin() {
  return {
    setReminders: vi.fn(async () => ({})),
    clearReminders: vi.fn(async () => ({})),
    addListener: vi.fn((event, fn) => { tapListener = fn; return Promise.resolve({ remove: vi.fn() }) }),
  }
}

// The app's own opener asks first in the middle of a quiz (src/app/OutsideTapOpener.jsx).
function Opener() {
  const navigate = useNavigate()
  useEffect(() => onTapToOpen(navigate), [navigate])
  return null
}

function mount() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <SlotReminders />
      <Opener />
      <Routes>
        <Route path="/dashboard" element={<p>Home</p>} />
        <Route path="/focus" element={<p>Focus page</p>} />
        <Route path="/study-topic" element={<p>Topic page</p>} />
        <Route path="/subjects/:id" element={<p>Subject page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  auth.value = LEARNER_AUTH
  slotRead = null
  window.localStorage.clear()
  resetPhoneRingForTests()
  tapListener = null
  runtime.native = true
  runtime.plugin = fakePlugin()
})

describe('SlotReminders › the reminder from a guided lesson', () => {
  const ask = (over) => window.localStorage.setItem(ONCE_REMINDER_KEY, JSON.stringify({ uid: 'u1', day: '2026-12-17', minute: 590, text: 'Time to learn!', path: '/focus', ...over }))

  it('shows once, and opens what it is for', async () => {
    ask()
    mount()
    expect(await screen.findByText('Time to learn!')).toBeInTheDocument()
    expect(window.localStorage.getItem(ONCE_REMINDER_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Open' }))
    expect(screen.getByText('Focus page')).toBeInTheDocument()
    expect(screen.queryByText('Time to learn!')).toBeNull()
  })

  it('waits for its time, and for its owner', async () => {
    for (const over of [{ minute: 610 }, { uid: 'u2' }]) {
      ask(over)
      const { unmount } = mount()
      await act(async () => {})
      expect(screen.queryByText('Time to learn!')).toBeNull()
      expect(window.localStorage.getItem(ONCE_REMINDER_KEY)).not.toBeNull()
      unmount()
    }
  })
})

describe('SlotReminders › phone ringing', () => {
  it('hands the timetable to the phone when ringing is on', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    mount()
    await waitFor(() => expect(runtime.plugin.setReminders).toHaveBeenCalledTimes(1))
    const { reminders } = runtime.plugin.setReminders.mock.calls[0][0]
    expect(reminders.map((r) => r.key)).toEqual(['s1:0', 's1:3'])
    expect(reminders[0]).toMatchObject({ weekday: 0, minute: 960, path: '/subjects/mathematics' })
    expect(reminders[0].text).toMatch(/^Time to study .+, 16:00 to 16:45$/)
    expect(runtime.plugin.clearReminders).not.toHaveBeenCalled()
  })

  it('takes the reminders off the phone when ringing is off', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: false }))
    mount()
    await waitFor(() => expect(runtime.plugin.clearReminders).toHaveBeenCalled())
    expect(runtime.plugin.setReminders).not.toHaveBeenCalled()
  })

  it('takes them off when all reminders are switched off, even with ringing on', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: false, ring: true }))
    mount()
    await waitFor(() => expect(runtime.plugin.clearReminders).toHaveBeenCalled())
    expect(runtime.plugin.setReminders).not.toHaveBeenCalled()
  })

  it('opens the subject when a ringing reminder is tapped', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    mount()
    await waitFor(() => expect(tapListener).toBeTypeOf('function'))
    act(() => tapListener({ path: '/subjects/mathematics' }))
    expect(await screen.findByText('Subject page')).toBeInTheDocument()
  })

  it('ignores a tap that names anything but a subject page', async () => {
    mount()
    await waitFor(() => expect(tapListener).toBeTypeOf('function'))
    act(() => tapListener({ path: '/admin' }))
    expect(screen.getByText('Home')).toBeInTheDocument()
  })

  it('sends the topic page in its own field, once, and says whose reminders they are', async () => {
    slotTopic = 'Unit 2: Decimals'
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    mount()
    await waitFor(() => expect(runtime.plugin.setReminders).toHaveBeenCalled())
    const { reminders, owner } = runtime.plugin.setReminders.mock.calls[0][0]
    expect(owner).toBe('u1')
    expect(reminders[0]).toMatchObject({ path: '/subjects/mathematics', link: '/study-topic?subject=mathematics&topic=decimals' })
    act(() => tapListener({ path: reminders[0].link, owner }))
    expect(await screen.findByText('Topic page')).toBeInTheDocument()
    expect(runtime.plugin.setReminders).toHaveBeenCalledTimes(1)
    slotTopic = ''
  })

  it('opens nothing for another learner’s reminder on a shared phone', async () => {
    mount()
    await waitFor(() => expect(tapListener).toBeTypeOf('function'))
    act(() => tapListener({ path: '/subjects/mathematics', owner: 'u2' }))
    expect(screen.getByText('Home')).toBeInTheDocument()
  })

  it('opens the Focus room from its alarm', async () => {
    mount()
    await waitFor(() => expect(tapListener).toBeTypeOf('function'))
    act(() => tapListener({ path: '/focus', owner: 'u1' }))
    expect(await screen.findByText('Focus page')).toBeInTheDocument()
  })

  it('does not show the card again for a reminder answered on the phone', async () => {
    vi.setSystemTime(new Date('2026-12-17T16:01:00+02:00'))
    try {
      mount()
      await waitFor(() => expect(tapListener).toBeTypeOf('function'))
      // A cold start: the tap comes before the timetable has been read.
      act(() => tapListener({ path: '/subjects/mathematics', owner: 'u1' }))
      await waitFor(() => expect(window.localStorage.getItem('zs:tt:fired')).toMatch(/s1/))
      expect(screen.queryByRole('link', { name: 'Open' })).toBeNull()
    } finally { vi.setSystemTime(new Date('2026-12-17T10:00:00+02:00')) }
  })

  it('never hands one learner’s times over as another’s', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    const view = mount()
    await waitFor(() => expect(runtime.plugin.setReminders).toHaveBeenCalledTimes(1))
    let answer
    slotRead = () => new Promise((resolve) => { answer = resolve })
    auth.value = { ...LEARNER_AUTH, currentUser: { uid: 'u2' } }
    view.rerender(<MemoryRouter initialEntries={['/dashboard']}><SlotReminders /></MemoryRouter>)
    await act(async () => { await Promise.resolve() })
    expect(runtime.plugin.setReminders).toHaveBeenCalledTimes(1)
    await act(async () => { answer({ slots: [{ id: 's9', subject: 'english', topic: '', start: 600, len: 30, days: [1] }], busy: [] }) })
    await waitFor(() => expect(runtime.plugin.setReminders).toHaveBeenCalledTimes(2))
    const second = runtime.plugin.setReminders.mock.calls[1][0]
    expect([second.owner, second.reminders.map((r) => r.key)]).toEqual(['u2', ['s9:1']])
  })

  it('takes a saved timetable, and a changed choice, without reading it back', async () => {
    mount()
    await waitFor(() => expect(runtime.plugin.clearReminders).toHaveBeenCalled())
    slotRead = vi.fn(() => new Promise(() => {})) // a network that never answers
    act(() => announceTimetableChange({ uid: 'u1', timetable: { slots: [{ id: 's7', subject: 'english', topic: '', start: 600, len: 30, days: [1] }], busy: [] } }))
    act(() => { writeReminderPrefs({ on: true, ring: true }) })
    await waitFor(() => expect(runtime.plugin.setReminders).toHaveBeenCalledTimes(1))
    expect(runtime.plugin.setReminders.mock.calls[0][0].reminders.map((r) => r.key)).toEqual(['s7:1'])
    expect(slotRead).not.toHaveBeenCalled()
  })

  it('tells the home screen widget about a changed timetable', async () => {
    runtime.widget = { save: vi.fn(async () => {}) }
    await saveStudyWidget({ v: 1, streak: 3, plan: [], slots: [] }, 'u1')
    mount()
    await waitFor(() => expect(runtime.widget.save).toHaveBeenCalledTimes(2))
    const sent = JSON.parse(runtime.widget.save.mock.calls[1][0].data)
    expect(sent).toMatchObject({ streak: 3, slots: [{ subject: 'Mathematics', start: 960, len: 45, days: [0, 3] }] })
    runtime.widget = null
  })

  it('hands nothing over on the website', async () => {
    runtime.native = false
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    mount()
    await act(async () => { await Promise.resolve() })
    expect(runtime.plugin.setReminders).not.toHaveBeenCalled()
    expect(runtime.plugin.clearReminders).not.toHaveBeenCalled()
  })
})

describe('SlotReminders › app start-up', () => {
  it('leaves the phone\'s reminders alone while sign-in is still loading', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    auth.value = { currentUser: null, userProfile: null, isLearner: false, authReady: false, loading: true }
    mount()
    await act(async () => { await Promise.resolve() })
    expect(runtime.plugin.clearReminders).not.toHaveBeenCalled()
    expect(runtime.plugin.setReminders).not.toHaveBeenCalled()
  })

  it('leaves them alone while a signed-in learner\'s profile is still loading', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    auth.value = { currentUser: { uid: 'u1' }, userProfile: null, isLearner: false, authReady: true, loading: true }
    mount()
    await act(async () => { await Promise.resolve() })
    expect(runtime.plugin.clearReminders).not.toHaveBeenCalled()
  })

  it('takes them off once sign-in has finished with nobody signed in', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    auth.value = { currentUser: null, userProfile: null, isLearner: false, authReady: true, loading: false }
    mount()
    await waitFor(() => expect(runtime.plugin.clearReminders).toHaveBeenCalled())
  })

  it('takes them off for a signed-in account that is not a learner', async () => {
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true, ring: true }))
    auth.value = { currentUser: { uid: 't1' }, userProfile: { role: 'teacher' }, isLearner: false, authReady: true, loading: false }
    mount()
    await waitFor(() => expect(runtime.plugin.clearReminders).toHaveBeenCalled())
  })
})

describe('SlotReminders › the card', () => {
  const atFour = async (topic) => {
    slotTopic = topic
    runtime.native = false
    vi.setSystemTime(new Date('2026-12-17T16:01:00+02:00'))
    try {
      mount()
      return await screen.findByRole('link', { name: 'Open' })
    } finally { vi.setSystemTime(new Date('2026-12-17T10:00:00+02:00')); slotTopic = '' }
  }

  it('opens the subject for a slot with no topic, and reads no topics for it', async () => {
    readNotes.mockClear()
    expect(await atFour('')).toHaveAttribute('href', '/subjects/mathematics')
    expect(readNotes).not.toHaveBeenCalled()
  })

  it('opens the topic when it has a note', async () => {
    await atFour('Unit 2: Decimals')
    await waitFor(() => expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/study-topic?subject=mathematics&topic=decimals'))
  })
})

describe('SlotReminders › during a quiz', () => {
  it('waits, silent, while a question is up and shows once the quiz is over', async () => {
    runtime.native = false
    window.localStorage.setItem('zs:tt:reminders', JSON.stringify({ on: true }))
    // Thursday 16:00 in Lusaka: the slot starts now.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-17T16:00:10+02:00'))
    const quizOver = interruptionBudget.pushContext('quiz_active')
    try {
      mount()
      await act(async () => { await vi.advanceTimersByTimeAsync(41000) })
      expect(screen.queryByText(/Time to study/)).toBeNull()
      quizOver()
      await act(async () => { await vi.advanceTimersByTimeAsync(21000) })
      expect(screen.getByText(/^Time to study Mathematics, 16:00 to 16:45$/)).toBeInTheDocument()
    } finally {
      quizOver()
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-17T10:00:00+02:00'))
    }
  })
})
