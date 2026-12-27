/**
 * PapersOnlyForTeachers: a teacher's old, shared or typed quiz link opens the
 * paper; learners, visitors and admins get the quiz as before.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))

import { useAuth } from '../../contexts/AuthContext'
import PapersOnlyForTeachers from './PapersOnlyForTeachers'

const QUIZ = 'quiz-page'

function Where() {
  const { pathname, search } = useLocation()
  return <span data-testid="where">{pathname + search}</span>
}

function open(path) {
  const guarded = <PapersOnlyForTeachers><div>{QUIZ}</div></PapersOnlyForTeachers>
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/papers/:paperId/quiz" element={guarded} />
        <Route path="/papers/:paperId/practice" element={guarded} />
        <Route path="/topics" element={guarded} />
        <Route path="/topics/:grade/:subject/:topic" element={guarded} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('PapersOnlyForTeachers', () => {
  it.each([
    ['/papers/p1/quiz', '/papers/p1'],
    ['/papers/p1/quiz?mode=practice', '/papers/p1'],
    ['/papers/p1/practice', '/papers/p1'],
    ['/topics', '/papers'],
    ['/topics/7/mathematics/fractions', '/papers'],
  ])('takes a teacher from %s to %s', (from, to) => {
    useAuth.mockReturnValue({ isTeacher: true, isAdmin: false })
    open(from)
    expect(screen.getByTestId('where').textContent).toBe(to)
    expect(screen.queryByText(QUIZ)).not.toBeInTheDocument()
  })

  it.each([
    ['a learner', { isLearner: true, isTeacher: false, isAdmin: false }],
    ['a signed-out visitor, or an account still loading', { isTeacher: false, isAdmin: false }],
    ['an admin, who is a teacher too', { isTeacher: true, isAdmin: true }],
  ])('leaves %s on the quiz', (_, auth) => {
    useAuth.mockReturnValue(auth)
    open('/papers/p1/quiz')
    expect(screen.getByTestId('where').textContent).toBe('/papers/p1/quiz')
    expect(screen.getByText(QUIZ)).toBeInTheDocument()
  })
})
