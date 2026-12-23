/**
 * My timetable. The rules are node-tested in lib/studyTimetableCore.test.js;
 * what needs a DOM: the week is drawn from what was saved, a new slot is
 * saved as the four stored fields and nothing else, the form opens inside the
 * day that was tapped, the time picker jumps straight to an hour, the page
 * opens on today, a clash is named before saving, a failed save puts the
 * timetable back and says so, and the Reminders switches say only what they
 * can do and ask for notification permission only when turned on.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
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

import StudyTimetablePage from './StudyTimetablePage'

// Thursday 17 December 2026, 15:00 in Lusaka.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-17T15:00:00+02:00'))

function mount() {
  return render(<MemoryRouter initialEntries={['/study-timetable']}><StudyTimetablePage /></MemoryRouter>)
}

beforeEach(() => {
  window.localStorage.clear()
  delete window.Notification
  Element.prototype.scrollIntoView = vi.fn()
  save.mockReset()
  save.mockResolvedValue(undefined)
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

  it('adds a study slot and saves only the timetable fields', async () => {
    mount()
    const sunday = await screen.findByRole('region', { name: 'Sunday 20 Dec' })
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
    expect(screen.getByRole('alert')).toHaveTextContent('This runs into another study slot on Thursday (16:00 to 16:45).')
  })

  it('puts the timetable back and says so when a save fails', async () => {
    save.mockRejectedValue(new Error('offline'))
    mount()
    const today = await screen.findByRole('region', { name: 'Today, Thursday 17 Dec' })
    fireEvent.click(within(today).getByRole('button', { name: /^Edit Unit 1: Fractions/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete slot' }))
    expect(await screen.findByText(/could not be saved/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Today, Thursday 17 Dec' })).getByText('Unit 1: Fractions')).toBeInTheDocument()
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
    const sunday = await screen.findByRole('region', { name: 'Sunday 20 Dec' })
    fireEvent.click(within(sunday).getByRole('button', { name: '+ Add slot' }))
    const heading = within(sunday).getByRole('heading', { name: 'Add study slot' })
    expect(document.activeElement).toBe(heading)
    // The other days keep their own Add button.
    const monday = screen.getByRole('region', { name: 'Monday 14 Dec' })
    expect(within(monday).getByRole('button', { name: '+ Add slot' })).toBeInTheDocument()
    expect(within(monday).queryByRole('heading', { name: 'Add study slot' })).toBeNull()
  })

  it('jumps straight to an hour with the 24-hour picker', async () => {
    mount()
    const sunday = await screen.findByRole('region', { name: 'Sunday 20 Dec' })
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
