/**
 * My class, from the Class List to a child moving up a level. The database is a
 * stand-in that keeps documents and merges as Firestore does; the names are
 * made up.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { questionsFor } from '../lib/quickCheck'
import { ZedphonicsCheckPage, ZedphonicsClassPage, ZedphonicsLessonPage, ZedphonicsTeacherPage } from './Zedphonics'

const account = vi.hoisted(() => ({ currentUser: { uid: 'teacher' }, isTeacher: true, userProfile: { role: 'teacher', teacherPlan: 'pro' } }))
const db = vi.hoisted(() => ({ saved: {}, refuse: false, registers: [], rosters: {}, broken: false }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => account }))
vi.mock('../../../firebase/config', () => ({ db: {} }))
vi.mock('../../../utils/classRegister', () => ({ listTeacherRegisters: vi.fn(async () => { if (db.broken) throw new Error('offline'); return db.registers }) }))
vi.mock('../../../utils/classRoster', () => ({ listRoster: vi.fn(async (id) => db.rosters[id] || []) }))
vi.mock('firebase/firestore', () => ({
  collection: (_, ...path) => path.join('/'),
  doc: (at, id) => `${at}/${id}`,
  serverTimestamp: () => 'now',
  getDoc: async (at) => ({ exists: () => at in db.saved, data: () => db.saved[at] }),
  setDoc: async (at, data, { merge }) => {
    if (db.refuse) throw new Error('refused')
    const old = db.saved[at] || {}
    db.saved[at] = merge ? { ...old, ...data, learners: { ...old.learners, ...data.learners } } : data
  },
}))

const at = (id) => `classRegisters/${id}/records/zedphonics`
const child = (id, fullName, more) => ({ id, fullName, status: 'active', dateOfBirth: '2019-05-04', parentPhone: '0970000000', ...more })
const open = (path) => render(
  <MemoryRouter initialEntries={[`/zedphonics/${path}`]}>
    <Routes>
      <Route path="/zedphonics/teacher" element={<ZedphonicsTeacherPage />} />
      <Route path="/zedphonics/teacher/class" element={<ZedphonicsClassPage />} />
      <Route path="/zedphonics/lesson/:sound" element={<ZedphonicsLessonPage />} />
      <Route path="/zedphonics/check/:stage" element={<ZedphonicsCheckPage />} />
    </Routes>
  </MemoryRouter>,
)
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
const tap = (name) => fireEvent.click(screen.getByRole('link', { name }))
const lines = async () => within(await screen.findByRole('region', { name: 'Children' })).getAllByRole('listitem').map((li) => li.textContent)

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  Object.assign(db, {
    saved: { [at('blue')]: { teacherUid: 'teacher', learners: { c2: { sound: 'sh', level: 3 }, gone: { sound: 't', level: 1 } } } },
    refuse: false, broken: false,
    registers: [{ id: 'blue', className: 'Grade 1 Blue' }],
    rosters: { blue: [child('c1', 'Bwalya Made-up'), child('c2', 'Kondwani Made-up'), child('c3', 'Left Made-up', { status: 'transferred' })], red: [child('r1', 'Thandiwe Made-up')] },
  })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('my class', () => {
  it('is reached from For teachers, and starts from the Class List', async () => {
    db.saved = {}
    open('teacher')
    tap(/My class/)
    expect(await screen.findByRole('heading', { name: 'No children here yet' })).toBeTruthy()
    press('Add from Class List')
    // Nobody left the class or came from it: two children, at the start.
    expect(await lines()).toEqual([expect.stringMatching(/^Bwalya Made-upssatLevel 1$/), expect.stringMatching(/^Kondwani Made-ups/)])
    expect(screen.getByText('Grade 1 Blue · 2 children. Only you see this list.')).toBeTruthy()
    expect(db.saved[at('blue')]).toEqual({ teacherUid: 'teacher', type: 'zedphonics', learners: {}, updatedAt: 'now' })
    press('Add from Class List')
    expect(screen.getByRole('status').textContent).toBe('Everyone on your Class List is already here.')
  })

  it('asks which class when there are more, and goes from one to the other', async () => {
    db.registers.push({ id: 'red', className: 'Grade 1 Red' }, { id: 'green', className: 'Grade 2' })
    open('teacher/class')
    expect(await lines()).toHaveLength(2)
    press('Add from Class List')
    press('Grade 1 Red')
    await waitFor(() => expect(screen.getByText('Thandiwe Made-up')).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Grade 1 Red' }).getAttribute('aria-pressed')).toBe('true')
    press('Grade 1 Blue')
    await waitFor(() => expect(screen.getByText('Kondwani Made-up')).toBeTruthy())
  })

  it('moves a child on after their lesson, and keeps nothing on the teacher\u2019s own account', async () => {
    open('teacher/class')
    await lines()
    tap('Bwalya Made-up is on s, as in sat. Open the lesson')
    while (screen.queryByRole('button', { name: 'Next' })) press('Next')
    expect(screen.getByRole('button', { name: 'Next letter' })).toBeTruthy()
    press('Back to teacher')
    expect(await screen.findByRole('heading', { name: 'Bwalya Made-up' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open the lesson' }).getAttribute('href')).toBe('/zedphonics/lesson/a?for=child&class=blue&child=c1')
    expect(db.saved[at('blue')].learners).toEqual({ c1: { sound: 'a', level: 1 }, c2: { sound: 'sh', level: 3 }, gone: { sound: 't', level: 1 } })
    expect(localStorage.length).toBe(0)
  })

  it('moves a child up when they pass the quick check, and not when they don\u2019t', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    open('teacher/class?class=blue&child=c2')
    await screen.findByText('Level 3, Digraphs')
    tap('Start the quick check')
    questionsFor(3).forEach(() => press('I don\u2019t know yet'))
    expect(screen.getByText('Good try!')).toBeTruthy()
    press('Back to teacher')
    await screen.findByText('Level 3, Digraphs')
    tap('Start the quick check')
    for (const q of questionsFor(3)) {
      fireEvent.click(document.querySelectorAll('.zph-check-picks button')[q.opts.indexOf(q.right)])
      await act(() => vi.advanceTimersByTimeAsync(500))
    }
    await waitFor(() => expect(screen.getByText('You know these!')).toBeTruthy())
    press('Back to teacher')
    expect(await screen.findByText('Level 4, Blends')).toBeTruthy()
    expect(db.saved[at('blue')].learners.c2).toEqual({ sound: 'bl', level: 4 })
    expect(localStorage.length).toBe(0)
  })

  it('lets the teacher set the level and the sound, and says when that was not saved', async () => {
    open('teacher/class?class=blue&child=c1')
    await screen.findByRole('heading', { name: 'Bwalya Made-up' })
    press('Level 5, Magic e')
    press('The sound i_e, as in bike')
    await waitFor(() => expect(db.saved[at('blue')].learners.c1).toEqual({ sound: 'i_e', level: 5 }))
    db.refuse = true
    press('Level 9, Other spellings')
    expect(await screen.findByText('That was not saved. Check your internet and try again.')).toBeTruthy()
    expect(screen.getByText('Level 5, Magic e')).toBeTruthy()
  })

  it('says when a lesson was not saved, and when the class does not load', async () => {
    db.refuse = true
    open('lesson/s?for=child&class=blue&child=c1')
    while (screen.queryByRole('button', { name: 'Next' })) press('Next')
    press('Back to teacher')
    expect(await screen.findByText(/The last lesson or quick check was not saved/)).toBeTruthy()
    cleanup()
    db.broken = true
    open('teacher/class')
    expect(await screen.findByRole('heading', { name: 'Your class did not load' })).toBeTruthy()
    db.broken = false
    press('Try again')
    expect(await lines()).toHaveLength(2)
  })

  it('copies no name, birthday or phone number', async () => {
    open('teacher/class?class=blue&child=c1')
    await screen.findByRole('heading', { name: 'Bwalya Made-up' })
    press('Level 2, CVC words')
    await waitFor(() => expect(db.saved[at('blue')].learners.c1.level).toBe(2))
    expect(JSON.stringify(db.saved)).not.toMatch(/Made-up|2019|097/)
    expect(document.body.textContent).not.toMatch(/2019|097/)
  })

  it('sends a teacher with no class to the Class List', async () => {
    db.registers = []
    open('teacher/class')
    expect((await screen.findByRole('link', { name: 'Open the Class List' })).getAttribute('href')).toBe('/teacher/register')
  })
})
