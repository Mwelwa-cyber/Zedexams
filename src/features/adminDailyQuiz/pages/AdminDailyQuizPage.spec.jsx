import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

const calls = vi.hoisted(() => ({}))
vi.mock('../../../firebase/config', () => ({ default: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_fns, name) => (...args) => calls[name](...args),
}))

import AdminDailyQuizPage from './AdminDailyQuizPage'

const question = (id, text, extra = {}) => ({
  id, text, subject: 'Mathematics', options: ['3', '4', '5'], correctIndex: 1, source: '', ...extra,
})
const day = (date, extra = {}) => ({
  grade: '7', date, docId: `7_${date}`, exists: true, status: 'ok', createdBy: 'cron',
  voidedQuestionIds: [], played: 3, questions: [question('q1', 'What is 2 + 2?'), question('q2', 'What is 9 - 5?')], ...extra,
})
const overview = (extra = {}) => ({
  date: '2026-12-24', tomorrow: '2026-12-25', grades: ['7'],
  today: [day('2026-12-24')], preview: [day('2026-12-25', { exists: false, questions: [] })],
  health: [{ grade: '7', eligible: 340, runwayDays: 68, level: 'ok' }],
  events: [{ id: 'e1', type: 'cron_write', grade: '7', date: '2026-12-24', at: '2026-12-23T22:05:00Z' }],
  ...extra,
})

let where = ''
function Where() { where = useLocation().search; return null }
const open = (path = '/admin/daily-quiz') => render(
  <MemoryRouter initialEntries={[path]}>
    <ToastProvider><AdminDailyQuizPage /><Where /></ToastProvider>
  </MemoryRouter>,
)

beforeEach(() => {
  calls.adminDailyQuizOverview = vi.fn(async () => ({ data: overview() }))
  calls.adminVoidDailyQuizQuestion = vi.fn(async () => ({ data: { recredited: 3, failed: 0 } }))
  calls.adminRunDailyQuizNow = vi.fn(async () => ({ data: { results: [{ grade: '7', ok: true, created: true, status: 'ok' }] } }))
  calls.adminDailyQuizFunnel = vi.fn(async () => ({ data: { steps: [], rulesRelaxed: [] } }))
})

describe('AdminDailyQuizPage', () => {
  it('opens on today with the options, the right answer and how many have played', async () => {
    open()
    const q = await screen.findByRole('article', { name: 'Question 1' })
    expect(within(q).getByText(/What is 2 \+ 2/)).toBeInTheDocument()
    expect(within(q).getByText('Right answer').closest('li')).toHaveTextContent('B4')
    expect(screen.getByText('3 learners have played.')).toBeInTheDocument()
    expect(screen.queryByText(/editable/i)).toBeNull()
  })

  it('draws a question stored as HTML, with its table, and never prints tags', async () => {
    const html = '<p>Which group is correct?</p><table class="etable"><tbody><tr><th colspan="1"><p>Primary</p></th></tr><tr><td><p>Blue</p></td></tr></tbody></table>'
    calls.adminDailyQuizOverview = vi.fn(async () => ({
      data: overview({ today: [day('2026-12-24', { questions: [question('q1', html, { options: ['<p>Red</p>', 'Blue'] })] })] }),
    }))
    open()
    const q = await screen.findByRole('article', { name: 'Question 1' })
    expect(q.textContent).not.toMatch(/<|colspan/)
    expect(await within(q).findByRole('table')).toHaveTextContent('Primary')
    fireEvent.click(within(q).getByRole('button', { name: 'Remove this question' }))
    expect((await screen.findByRole('alertdialog')).textContent).not.toContain('<')
  })

  it('asks before removing a question, and does nothing on Keep it', async () => {
    open()
    const q = await screen.findByRole('article', { name: 'Question 1' })
    fireEvent.click(within(q).getByRole('button', { name: 'Remove this question' }))
    const ask = await screen.findByRole('alertdialog')
    expect(ask).toHaveTextContent('What is 2 + 2?')
    expect(ask).toHaveTextContent('Every learner who played gets its 10 points')
    expect(ask).toHaveTextContent('This cannot be undone')
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it' }))
    expect(calls.adminVoidDailyQuizQuestion).not.toHaveBeenCalled()

    fireEvent.click(within(q).getByRole('button', { name: 'Remove this question' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove the question' }))
    await waitFor(() => expect(calls.adminVoidDailyQuizQuestion).toHaveBeenCalledWith({ grade: '7', date: '2026-12-24', questionId: 'q1' }))
    expect(await screen.findByText('The question is removed. 3 learners got the 10 points.')).toBeInTheDocument()
  })

  it('a removed question can pay missed learners again without a question', async () => {
    calls.adminDailyQuizOverview = vi.fn(async () => ({ data: overview({ today: [day('2026-12-24', { voidedQuestionIds: ['q1'] })] }) }))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Give the points again' }))
    await waitFor(() => expect(calls.adminVoidDailyQuizQuestion).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('says so when a question has no right answer saved, but not when the server did not say', async () => {
    const { correctIndex: _dropped, ...older } = question('q2', 'Older answer')
    calls.adminDailyQuizOverview = vi.fn(async () => ({
      data: overview({ today: [day('2026-12-24', { questions: [question('q1', 'No key', { correctIndex: null }), older] })] }),
    }))
    open()
    await screen.findByText(/No key/)
    expect(screen.getAllByText(/No right answer is saved/)).toHaveLength(1)
  })

  it('keeps the tab in the address and makes tomorrow from there', async () => {
    open('/admin/daily-quiz?tab=tomorrow')
    fireEvent.click(await screen.findByRole('button', { name: 'Make tomorrow’s quiz now' }))
    await waitFor(() => expect(calls.adminRunDailyQuizNow).toHaveBeenCalledWith({ date: '2026-12-25' }))
    expect(await screen.findByText(/Tomorrow’s quiz is made/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Questions left' }))
    expect(where).toBe('?tab=left')
    expect(screen.getByText(/340 questions ready, enough for about 68 days/)).toBeInTheDocument()
  })

  it('keeps the history folded, in sentences', async () => {
    const { container } = open()
    await screen.findByRole('article', { name: 'Question 1' })
    expect(screen.queryByText(/was made automatically/)).toBeNull()
    const details = container.querySelector('details')
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(await screen.findByText('Grade 7 quiz for 24 December was made automatically.')).toBeInTheDocument()
    expect(screen.getByText('24 Dec 00:05')).toBeInTheDocument()
  })

  it('a failed load offers Try again and never an empty day', async () => {
    calls.adminDailyQuizOverview = vi.fn(async () => { throw new Error('internal') })
    open()
    expect(await screen.findByText('The daily quiz did not load')).toBeInTheDocument()
    expect(screen.queryByText(/internal/)).toBeNull()
    calls.adminDailyQuizOverview = vi.fn(async () => ({ data: overview() }))
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('article', { name: 'Question 1' })).toBeInTheDocument()
  })
})
