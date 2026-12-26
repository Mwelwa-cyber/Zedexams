/**
 * My timetable. The rules are node-tested in lib/studyTimetableCore.test.js;
 * what needs a DOM: the week is drawn from what was saved, a new slot is
 * saved as the four stored fields and nothing else, the form opens inside the
 * day that was tapped, the time picker jumps straight to an hour, the page
 * opens on today, a new slot starts on a free time, a clash is named before
 * saving, a repeating slot asks which days to delete and can be undone, the
 * save strip is true with no internet, a failed save puts the timetable back
 * and can be tried again, a week being made or offered never replaces a newer
 * change, "Study" opens the topic when it has a note, and the Reminders switches say only what they
 * can do and ask for notification permission only when turned on.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, userProfile: { grade: '7' } }),
}))

let stored
const save = vi.fn()
vi.mock('../lib/studyTimetableService', () => ({
  loadStudyTimetable: () => Promise.resolve(stored),
  saveStudyTimetable: (...a) => save(...a),
}))

const results = vi.fn()
vi.mock('../../../hooks/useLearnerFirestore', () => ({ useLearnerFirestore: () => ({ getUserResults: results }) }))

const topics = vi.fn()
vi.mock('../../../utils/topicQuizCatalog.js', () => ({
  getTopicCatalog: () => Promise.resolve({ grades: [] }),
  getGradeNoteTitles: () => topics(),
}))

import StudyTimetablePage from './StudyTimetablePage'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'

// Thursday 17 December 2026, 15:00 in Lusaka.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-17T15:00:00+02:00'))

function mount() {
  return render(<MemoryRouter initialEntries={['/study-timetable']}><StudyTimetablePage /></MemoryRouter>)
}

// Only today is drawn in full; another day is one line until it is tapped.
async function openDay(name) {
  const day = await screen.findByRole('region', { name })
  fireEvent.click(within(day).getByRole('button', { expanded: false }))
  return day
}

beforeEach(() => {
  window.localStorage.clear()
  delete window.Notification
  Element.prototype.scrollIntoView = vi.fn()
  save.mockReset()
  save.mockResolvedValue(undefined)
  results.mockReset()
  results.mockResolvedValue([])
  topics.mockReset()
  topics.mockResolvedValue([])
  stored = {
    slots: [{ id: 's1', subject: 'mathematics', topic: 'Unit 1: Fractions', start: 960, len: 45, days: [0, 3] }],
    busy: [{ id: 'b1', kind: 'chores', start: 1140, end: 1200, days: [3] }],
  }
})

describe('StudyTimetablePage', () => {
  it('draws this week from what was saved, with today marked', async () => {
    mount()
    expect(await screen.findByText('14 to 20 Dec')).toBeInTheDocument()
    const today = screen.getByRole('region', { name: 'Today, Thursday 17 Dec' })
    expect(within(today).getByText('Unit 1: Fractions')).toBeInTheDocument()
    expect(within(today).getByText('16:00')).toBeInTheDocument()
    expect(within(today).getByText('Break')).toBeInTheDocument()
    expect(within(today).getByText('Chores')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Sunday 20 Dec' })).getByText('Nothing planned.')).toBeInTheDocument()
  })

  it('draws today in full and every other day as one line that opens when tapped', async () => {
    mount()
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    expect(within(today).getByRole('button', { name: /^Today, Thursday 17 Dec/ })).toHaveAttribute('aria-expanded', 'true')
    const monday = screen.getByRole('region', { name: 'Monday 14 Dec' })
    // Closed: the slot is named, with nothing to edit or add yet.
    expect(within(monday).getByText('Unit 1: Fractions')).toBeInTheDocument()
    expect(within(monday).queryByRole('button', { name: '+ Add slot' })).toBeNull()
    expect(within(monday).queryByText('Break')).toBeNull()
    await openDay('Monday 14 Dec')
    expect(within(monday).getByRole('button', { name: '+ Add slot' })).toBeInTheDocument()
    expect(within(monday).getByRole('button', { name: /^Edit Unit 1: Fractions/ })).toBeInTheDocument()
    expect(within(monday).getByText('Break')).toBeInTheDocument()
    // And closes again.
    fireEvent.click(within(monday).getByRole('button', { expanded: true }))
    expect(within(monday).queryByRole('button', { name: '+ Add slot' })).toBeNull()
  })

  it('adds a study slot and saves only the timetable fields', async () => {
    mount()
    const sunday = await openDay('Sunday 20 Dec')
    fireEvent.click(within(sunday).getByRole('button', { name: '+ Add slot' }))
    fireEvent.click(screen.getByRole('radio', { name: 'English' }))
    fireEvent.click(screen.getByRole('radio', { name: '60 min' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start time later' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save slot' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const [uid, saved] = save.mock.calls[0]
    expect(uid).toBe('u1')
    const added = saved.slots.find((s) => s.subject === 'english')
    expect(added).toMatchObject({ topic: '', start: 975, len: 60, days: [6] })
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Sunday 20 Dec' })).getByText('16:15')).toBeInTheDocument()
  })

  it('says a busy time needs a day when none is picked', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '+ Add busy time' }))
    const days = screen.getByRole('group', { name: 'Busy days' })
    for (const day of within(days).getAllByRole('button', { pressed: true })) fireEvent.click(day)
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one day.')
    expect(screen.getByRole('button', { name: 'Add busy time' })).toBeDisabled()
  })

  it('names a clash before saving', async () => {
    mount()
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    fireEvent.click(within(today).getByRole('button', { name: '+ Add slot' }))
    // Starts after the Maths slot and its break, on a subject not used yet.
    expect(screen.getByRole('combobox', { name: 'Start time hour' })).toHaveValue('17')
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.change(screen.getByRole('combobox', { name: 'Start time hour' }), { target: { value: '16' } })
    expect(screen.getByRole('alert')).toHaveTextContent('This runs into another study slot on Thursday (16:00 to 16:45).')
  })

  const deleteToday = async () => {
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    fireEvent.click(within(today).getByRole('button', { name: /^Edit Unit 1: Fractions/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete slot' }))
  }
  const inDay = (name) => within(screen.getByRole('region', { name })).queryByText('Unit 1: Fractions')

  it('asks which days before deleting a slot that repeats, and can undo', async () => {
    mount()
    await deleteToday()
    expect(save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Only Thursday' }))
    expect(save.mock.calls[0][1].slots).toMatchObject([{ id: 's1', days: [0] }])
    expect(inDay('Today, Thursday 17 Dec')).toBeNull()
    expect(inDay('Monday 14 Dec')).toBeInTheDocument()
    expect(await screen.findByText('Slot deleted')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(save.mock.calls[1][1].slots).toMatchObject([{ id: 's1', days: [0, 3] }])
    expect(inDay('Today, Thursday 17 Dec')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('deletes a repeating slot from every day only when told to, and keeps it on Keep it', async () => {
    mount()
    await deleteToday()
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete slot' }))
    fireEvent.click(screen.getByRole('button', { name: 'Every day it repeats (Mon, Thu)' }))
    expect(save.mock.calls[0][1].slots).toEqual([])
  })

  it('a slot on one day goes at once, with Undo', async () => {
    stored.slots[0].days = [3]
    mount()
    await deleteToday()
    expect(save.mock.calls[0][1].slots).toEqual([])
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })

  it('with no internet says the change is on this phone, not "Saving…" for ever', async () => {
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
    save.mockReturnValue(new Promise(() => {})) // Firestore waits for the server
    try {
      mount()
      fireEvent.click(await screen.findByRole('button', { name: '+ Add busy time' }))
      fireEvent.click(screen.getByRole('button', { name: 'Add busy time' }))
      expect(screen.getByText('Saved on this phone. It will sync when you are online.')).toBeInTheDocument()
    } finally { onLine.mockRestore() }
  })

  it('opens the slot\u2019s topic when it has a note, else its subject', async () => {
    stored.slots.push({ id: 's2', subject: 'mathematics', topic: 'Unit 2: Decimals', start: 1050, len: 45, days: [3] })
    topics.mockResolvedValue([{ id: 'n1', title: '2.1 Decimals', subject: 'Mathematics' }])
    mount()
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    const links = () => within(today).getAllByRole('link', { name: 'Study ›' }).map((a) => a.getAttribute('href'))
    await waitFor(() => expect(links()).toEqual(['/subjects/mathematics', '/study-topic?subject=mathematics&topic=decimals']))
    // And the form offers the topics that open, by the name Study a topic uses.
    fireEvent.click(within(today).getByRole('button', { name: /^Edit Unit 2: Decimals/ }))
    const ready = screen.getByRole('group', { name: 'Notes ready to study' })
    expect(within(ready).getByRole('option', { name: 'Decimals' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Topic' })).toHaveValue('Unit 2: Decimals')
  })

  it('the phone\'s Back closes the open form and stays on the page', async () => {
    mount()
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    fireEvent.click(within(today).getByRole('button', { name: /^Edit Unit 1: Fractions/ }))
    expect(screen.getByRole('button', { name: 'Delete slot' })).toBeInTheDocument()
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(screen.queryByRole('button', { name: 'Delete slot' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+ Add busy time' }))
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(screen.getByRole('button', { name: '+ Add busy time' })).toBeInTheDocument()
    expect(handleBackPress()).toBe(false)
  })

  it('puts the timetable back and says so when a save fails', async () => {
    save.mockRejectedValue(new Error('offline'))
    mount()
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    fireEvent.click(within(today).getByRole('button', { name: /^Edit Unit 1: Fractions/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete slot' }))
    fireEvent.click(screen.getByRole('button', { name: 'Only Thursday' }))
    expect(await screen.findByText(/could not be saved/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Today, Thursday 17 Dec' })).getByText('Unit 1: Fractions')).toBeInTheDocument()
    // It stays until tried again (or closed), and trying again saves the same change.
    save.mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(save.mock.calls[1][1]).toEqual(save.mock.calls[0][1])
    expect(await screen.findByText('Slot deleted')).toBeInTheDocument()
  })

  it('two quick changes that are both refused leave neither on screen; a saved one stays', async () => {
    const calls = []
    save.mockImplementation(() => new Promise((resolve, reject) => { calls.push({ resolve, reject }) }))
    mount()
    const addBusy = async (kind) => {
      fireEvent.click(await screen.findByRole('button', { name: '+ Add busy time' }))
      fireEvent.change(screen.getByRole('combobox', { name: 'What' }), { target: { value: kind } })
      fireEvent.click(screen.getByRole('button', { name: 'Add busy time' }))
    }
    await addBusy('sport')
    await addBusy('prayer')
    expect(screen.getAllByText(/Sport/).length).toBeGreaterThan(0)
    calls[0].reject(new Error('refused'))
    calls[1].reject(new Error('refused'))
    expect(await screen.findByText(/could not be saved/)).toBeInTheDocument()
    expect(screen.queryByText(/Sport/)).toBeNull()
    expect(screen.queryByText(/Church/)).toBeNull()
    expect(screen.getAllByText(/Chores/).length).toBeGreaterThan(0)

    // Saved, then refused: back to the saved one.
    await addBusy('sport')
    await addBusy('prayer')
    calls[2].resolve()
    calls[3].reject(new Error('refused'))
    await waitFor(() => expect(screen.queryByText(/Church/)).toBeNull())
    expect(screen.getAllByText(/Sport/).length).toBeGreaterThan(0)
  })

  it('adds a busy time from the fixed list', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: '+ Add busy time' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'What' }), { target: { value: 'sport' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add busy time' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0][1].busy.map((b) => b.kind)).toEqual(['chores', 'sport'])
  })

  it('opens the form inside the day that was tapped, with focus in it', async () => {
    mount()
    const sunday = await openDay('Sunday 20 Dec')
    fireEvent.click(within(sunday).getByRole('button', { name: '+ Add slot' }))
    const heading = within(sunday).getByRole('heading', { name: 'Add study slot' })
    expect(document.activeElement).toBe(heading)
    // The other days keep their own Add button.
    const monday = await openDay('Monday 14 Dec')
    expect(within(monday).getByRole('button', { name: '+ Add slot' })).toBeInTheDocument()
    expect(within(monday).queryByRole('heading', { name: 'Add study slot' })).toBeNull()
  })

  it('jumps straight to an hour with the 24-hour picker', async () => {
    mount()
    const sunday = await openDay('Sunday 20 Dec')
    fireEvent.click(within(sunday).getByRole('button', { name: '+ Add slot' }))
    fireEvent.click(screen.getByRole('radio', { name: 'English' }))
    const hour = screen.getByRole('combobox', { name: 'Start time hour' })
    expect(hour.querySelector('option').textContent).toBe('05')
    fireEvent.change(hour, { target: { value: '18' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Start time minutes' }), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save slot' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const added = save.mock.calls[0][1].slots.find((x) => x.subject === 'english')
    expect(added.start).toBe(18 * 60 + 30)
  })

  it('opens scrolled to today, once, without moving focus', async () => {
    mount()
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
    expect(Element.prototype.scrollIntoView.mock.contexts[0]).toBe(today)
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(today.contains(document.activeElement)).toBe(false)
  })

  it('with nothing planned, opens at the top on the button that fills the week', async () => {
    stored = { slots: [], busy: [] }
    mount()
    expect(await screen.findByRole('button', { name: 'Make a week for me' })).toBeInTheDocument()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Add my first study time' }))
    const today = screen.getByRole('region', { name: 'Today, Thursday 17 Dec' })
    expect(within(today).getByRole('heading', { name: 'Add study slot' })).toBeInTheDocument()
  })

  it('makes a week from one question, saves it only on "Use this week", in one write, with Undo', async () => {
    stored = { slots: [], busy: [{ id: 'b1', kind: 'sport', start: 900, end: 1140, days: [1] }] }
    results.mockResolvedValue([{ subject: 'science', percentage: 30 }, { subject: 'english', percentage: 95 }])
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Make a week for me' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'When do you like to study?' }))
    fireEvent.click(screen.getByRole('button', { name: 'After school' }))
    expect(await screen.findByRole('heading', { name: 'Here is your week' })).toBeInTheDocument()
    // The preview is the week itself; the weakest subject is on Monday.
    const monday = screen.getByRole('region', { name: 'Monday 14 Dec' })
    expect(within(monday).getByText('16:00')).toBeInTheDocument()
    expect(within(monday).getByText(/Science/)).toBeInTheDocument()
    expect(within(monday).queryByRole('button')).toBeNull()
    expect(screen.getByText(/You are busy then on Tuesday/)).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Use this week' }))
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][1].slots).toHaveLength(4)
    expect(save.mock.calls[0][1].busy).toHaveLength(1)
    expect(await screen.findByText('Your week is ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(save.mock.calls[1][1].slots).toEqual([])
    expect(screen.getByRole('button', { name: 'Make a week for me' })).toBeInTheDocument()
  })

  it('"Not now" leaves the timetable as it was, and a time with no room says so', async () => {
    stored = { slots: [], busy: [{ id: 'b1', kind: 'other', start: 300, end: 480, days: [0, 1, 2, 3, 4] }] }
    results.mockRejectedValue(new Error('offline')) // only the order needs it
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Make a week for me' }))
    fireEvent.click(screen.getByRole('button', { name: 'Before school' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You are busy then on every school day.')
    fireEvent.click(screen.getByRole('button', { name: 'In the evening' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(save).not.toHaveBeenCalled()
    expect(screen.queryByText('18:30')).toBeNull()
    expect(screen.getByRole('button', { name: 'Make a week for me' })).toBeInTheDocument()
  })

  describe('a change made while a week is being made or offered', () => {
    // The scores are late, so the week is still being made.
    const askWithLateScores = async () => {
      let arrive
      results.mockReturnValue(new Promise((resolve) => { arrive = () => act(async () => { resolve([]) }) }))
      mount()
      fireEvent.click(await screen.findByRole('button', { name: 'Make a week for me' }))
      fireEvent.click(screen.getByRole('button', { name: 'Before school' }))
      await waitFor(() => expect(results).toHaveBeenCalled())
      return arrive
    }
    const offered = () => screen.queryByRole('heading', { name: 'Here is your week' })

    it('a study slot saved in the wait is kept, and no week is offered over it', async () => {
      stored = { slots: [], busy: [] }
      const scoresArrive = await askWithLateScores()
      const saturday = await openDay('Saturday 19 Dec')
      fireEvent.click(within(saturday).getByRole('button', { name: '+ Add slot' }))
      fireEvent.click(screen.getByRole('radio', { name: 'English' }))
      await scoresArrive()
      // The form being filled in is not taken away either.
      expect(offered()).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Save slot' }))
      expect(save).toHaveBeenCalledTimes(1)
      expect(within(saturday).getByText('16:00')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Use this week' })).toBeNull()
    })

    it('a busy time being added stops the wait; asking again plans round it', async () => {
      stored = { slots: [], busy: [] }
      const scoresArrive = await askWithLateScores()
      fireEvent.click(screen.getByRole('button', { name: '+ Add busy time' }))
      await scoresArrive()
      expect(offered()).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Add busy time' }))
      results.mockResolvedValue([])
      fireEvent.click(screen.getByRole('button', { name: 'In the evening' }))
      await waitFor(() => expect(offered()).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'Use this week' }))
      expect(save.mock.calls[1][1].busy).toHaveLength(1)
      expect(save.mock.calls[1][1].slots.length).toBeGreaterThan(0)
    })

    it('Undo while a week is offered brings the slot back and takes the offer away', async () => {
      stored = { slots: [{ ...stored.slots[0], days: [3] }], busy: [] }
      mount()
      await deleteToday()
      fireEvent.click(screen.getByRole('button', { name: 'Make a week for me' }))
      fireEvent.click(screen.getByRole('button', { name: 'Before school' }))
      await waitFor(() => expect(offered()).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(offered()).toBeNull()
      expect(inDay('Today, Thursday 17 Dec')).toBeInTheDocument()
    })
  })

  it('says when a day already gone comes round again', async () => {
    mount()
    const monday = await openDay('Monday 14 Dec')
    expect(within(monday).getByText('Next: Mon 21 Dec')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Friday 18 Dec' })).queryByText(/^Next:/)).toBeNull()
  })

  it('says reminders work only while ZedExams is open, and keeps the choice on this device', async () => {
    mount()
    await screen.findByText('14 to 20 Dec')
    expect(screen.getByText(/while it is open on this device\. It can’t remind you when it is closed\./)).toBeInTheDocument()
    const sw = screen.getByRole('switch', { name: 'Reminders' })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(JSON.parse(window.localStorage.getItem('zs:tt:reminders'))).toMatchObject({ on: false, notify: false })
  })

  it('asks for notification permission only when the learner turns it on', async () => {
    const requestPermission = vi.fn(async () => 'granted')
    window.Notification = { permission: 'default', requestPermission }
    mount()
    await screen.findByText('14 to 20 Dec')
    const sw = screen.getByRole('switch', { name: 'Browser notifications' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(requestPermission).not.toHaveBeenCalled()
    fireEvent.click(sw)
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(requestPermission).toHaveBeenCalledTimes(1)
  })

  it('says so when the browser has blocked notifications', async () => {
    window.Notification = { permission: 'denied', requestPermission: vi.fn() }
    mount()
    await screen.findByText('14 to 20 Dec')
    fireEvent.click(screen.getByRole('switch', { name: 'Browser notifications' }))
    expect(await screen.findByText('Notifications are blocked for ZedExams in this browser’s settings.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Browser notifications' })).toHaveAttribute('aria-checked', 'false')
  })
})
