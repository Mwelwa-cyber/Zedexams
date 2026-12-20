/**
 * The paper page's quiz card after a Carry on button on the Papers list
 * (owner, 2026-12-20: Carry on opens the paper first). With `carryOnMode` the
 * button reads "Carry on quiz" and opens the quiz in that run's mode, where
 * Start picks the run up; without it, "Start quiz" as before.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PaperQuizPanel } from './PaperPanels'
import { PAPER_QUIZ_STATE } from '../../lib/paperQuizReady'

const paper = { id: 'm25', grade: '7', subject: 'mathematics', year: 2025, quizId: 'q1', quizStatus: 'attached', durationMinutes: 60 }

function mount(props) {
  return render(
    <MemoryRouter>
      <PaperQuizPanel paper={paper} paperId="m25" quizState={PAPER_QUIZ_STATE.READY} quizCheck={{ questionCount: 50 }} {...props} />
    </MemoryRouter>,
  )
}

describe('PaperQuizPanel carry on', () => {
  it('says Start quiz and opens the quiz when the page was opened normally', () => {
    mount()
    expect(screen.getByRole('link', { name: /Start quiz/ })).toHaveAttribute('href', '/papers/m25/quiz')
    expect(screen.queryByRole('link', { name: /Carry on/ })).not.toBeInTheDocument()
  })

  it('says Carry on quiz and opens the run in exam mode', () => {
    mount({ carryOnMode: 'exam' })
    expect(screen.getByRole('link', { name: /Carry on quiz/ })).toHaveAttribute('href', '/papers/m25/quiz?mode=exam')
  })

  it('opens a practice run in practice mode', () => {
    mount({ carryOnMode: 'practice' })
    expect(screen.getByRole('link', { name: /Carry on quiz/ })).toHaveAttribute('href', '/papers/m25/quiz?mode=practice')
  })
})
