import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import TodayCard from './TodayCard'

const lesson = (n, over = false) => ({
  id: `l${n}`, time: `0${n}:00`, title: `Subject ${n}`, detail: 'Grade 5 A', over,
  to: '/teacher/lesson-plans/new', actionLabel: 'Plan',
})
const draw = (props) => render(<MemoryRouter><TodayCard {...props} /></MemoryRouter>)

describe('TodayCard', () => {
  it('is not drawn when today has no lessons', () => {
    expect(draw({ lessons: [] }).container).toBeEmptyDOMElement()
  })

  it('shows the next lessons first and the rest behind one button', async () => {
    const user = userEvent.setup()
    draw({ lessons: [lesson(1, true), lesson(2), lesson(3), lesson(4)], limit: 2 })
    expect(screen.queryByText('Subject 1')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Plan: Subject 2, Grade 5 A, 02:00' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'See all 4 lessons' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    await user.click(screen.getByRole('button', { name: 'Show fewer' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('says when the day’s lessons are over, and still leads to the register', () => {
    draw({ lessons: [lesson(1, true)] })
    expect(screen.getByText('No more lessons today.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'See today’s lesson' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mark register' })).toHaveAttribute('href', '/teacher/attendance')
  })
})
