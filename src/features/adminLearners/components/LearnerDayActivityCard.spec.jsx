import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import LearnerDayActivityCard, { DAYS_PER_PAGE } from './LearnerDayActivityCard'

const ts = (ms) => ({ toMillis: () => ms })
const MON_10 = Date.UTC(2026, 11, 14, 8, 0) // 10:00 Lusaka
const DAY = 24 * 60 * 60 * 1000
const now = new Date(MON_10 + 60 * 60 * 1000)

function show(sources) {
  return render(<LearnerDayActivityCard sources={sources} now={now} />)
}

describe('LearnerDayActivityCard', () => {
  it('lists what the learner did under each day', () => {
    show({
      results: { rows: [{ id: 'r1', quizTitle: 'Grade 7 Science 2019', subject: 'Science', percentage: 72, score: 36, totalMarks: 50, completedAt: ts(MON_10) }] },
      daily: { rows: [{ id: 'd1', date: '2026-12-13', status: 'submitted', correct: 8, total: 10, points: 80, submittedAt: ts(MON_10 - DAY) }] },
      games: { rows: [] },
      notes: { rows: [{ id: 'n1', title: 'What is Democracy?', subject: 'Social Studies', startedAt: ts(MON_10 - DAY), completedAt: ts(MON_10 - DAY) }] },
    })
    expect(screen.getByTestId('learner-day-last-active')).toHaveTextContent('Last active: Today')
    const days = screen.getAllByTestId('learner-day')
    expect(days).toHaveLength(2)
    expect(days[0]).toHaveTextContent('Today')
    expect(days[0]).toHaveTextContent('Grade 7 Science 2019')
    expect(days[0]).toHaveTextContent('72%')
    expect(days[0]).toHaveTextContent('10:00')
    expect(days[1]).toHaveTextContent('Yesterday')
    expect(days[1]).toHaveTextContent('8/10 correct · 80 points')
    expect(days[1]).toHaveTextContent('What is Democracy?')
    expect(days[1]).toHaveTextContent('Finished')
  })

  it('says so when nothing is on record', () => {
    show({ results: { rows: [] }, daily: { rows: [] }, games: { rows: [] }, notes: { rows: [] } })
    expect(screen.getByTestId('learner-day-last-active')).toHaveTextContent('No activity on record yet')
    expect(screen.getByText(/Nothing on record yet/)).toBeInTheDocument()
  })

  it('a source that failed is named, not shown as nothing done', () => {
    show({ results: { rows: [] }, daily: { error: true }, games: { rows: [] }, notes: { rows: [] } })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load Daily Quiz')
  })

  it('waits while a source is still loading', () => {
    show({ results: { rows: [] }, daily: null, games: { rows: [] }, notes: { rows: [] } })
    expect(screen.getByText('Loading activity…')).toBeInTheDocument()
  })

  it('shows older days on request', () => {
    const rows = Array.from({ length: DAYS_PER_PAGE + 3 }, (_, i) => ({ id: `r${i}`, quizTitle: `Q${i}`, completedAt: ts(MON_10 - i * DAY) }))
    show({ results: { rows }, daily: { rows: [] }, games: { rows: [] }, notes: { rows: [] } })
    expect(screen.getAllByTestId('learner-day')).toHaveLength(DAYS_PER_PAGE)
    fireEvent.click(screen.getByText('Show older days (3 more)'))
    expect(screen.getAllByTestId('learner-day')).toHaveLength(DAYS_PER_PAGE + 3)
  })
})
