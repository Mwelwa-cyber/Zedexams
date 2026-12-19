/**
 * My timetable. The rules are node-tested in lib/studyTimetableCore.test.js;
 * what needs a DOM: the week is drawn from what was saved, a new slot is
 * saved as the four stored fields and nothing else, a clash is named before
 * saving, and a failed save puts the timetable back and says so.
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
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sport' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add busy time' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0][1].busy.map((b) => b.kind)).toEqual(['chores', 'sport'])
  })

  it('says nothing about reminders it cannot send', async () => {
    mount()
    await screen.findByText('14 to 20 Dec')
    expect(screen.queryByText(/remind/i)).toBeNull()
  })
})
