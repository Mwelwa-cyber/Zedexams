/**
 * TeacherQuizTools — the teacher's version of a note's practice quiz.
 *
 * Pinned here:
 *   • "Download quiz" makes the question paper (no answers) and "Download
 *     answer key" makes the separate key, each from the one quiz read;
 *   • "Try it as a learner" opens an untimed preview that marks the choices
 *     only when the teacher asks, and writes nothing;
 *   • a quiz whose questions cannot be read says so instead of printing an
 *     empty paper.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const quiz = { id: 'q1', title: 'Fractions — Practice Quiz', grade: '7', subject: 'Mathematics', isPublished: true }
const questions = [
  { id: 'a', type: 'mcq', text: 'What is 1/2 + 1/4?', options: ['3/4', '2/6', '1/8', '2/4'], correctAnswer: 0, marks: 1, order: 1 },
  { id: 'b', type: 'mcq', text: 'Which is bigger?', options: ['1/3', '1/2'], correctAnswer: 1, marks: 1, order: 2 },
]
let readQuestions = questions
const getQuizById = vi.fn(async () => quiz)
const getQuestions = vi.fn(async () => readQuestions)
const downloadNoteQuizPdf = vi.fn(async () => true)

vi.mock('../../../hooks/useFirestore', () => ({ useFirestore: () => ({ getQuizById, getQuestions }) }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ userProfile: { role: 'teacher' }, isAdmin: false }) }))
vi.mock('../../../utils/teacherLibraryService', () => ({ isFreePlanTeacher: () => false }))
vi.mock('../../../engines/export-engine/noteQuizToPdf', async (orig) => ({
  ...(await orig()),
  downloadNoteQuizPdf: (...args) => downloadNoteQuizPdf(...args),
}))

import TeacherQuizTools from './TeacherQuizTools'

describe('TeacherQuizTools', () => {
  beforeEach(() => {
    readQuestions = questions
    getQuizById.mockClear()
    getQuestions.mockClear()
    downloadNoteQuizPdf.mockClear()
  })

  it('downloads the quiz and, separately, the answer key from one read', async () => {
    render(<TeacherQuizTools quizId="q1" quizTitle="Fractions — Practice Quiz" />)
    fireEvent.click(screen.getByRole('button', { name: 'Download quiz (PDF)' }))
    await waitFor(() => expect(downloadNoteQuizPdf).toHaveBeenCalledTimes(1))
    expect(downloadNoteQuizPdf.mock.calls[0][0]).toEqual({ quiz, questions })
    expect(downloadNoteQuizPdf.mock.calls[0][1].includeAnswers).toBe(false)

    await waitFor(() => expect(screen.getByRole('button', { name: 'Download answer key (PDF)' }).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Download answer key (PDF)' }))
    await waitFor(() => expect(downloadNoteQuizPdf).toHaveBeenCalledTimes(2))
    expect(downloadNoteQuizPdf.mock.calls[1][1].includeAnswers).toBe(true)
    expect(getQuestions).toHaveBeenCalledTimes(1)
  })

  it('opens an untimed preview and marks only on request', async () => {
    render(<TeacherQuizTools quizId="q1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Try it as a learner' }))
    expect(await screen.findByRole('dialog', { name: 'Try the quiz as a learner' })).toBeTruthy()
    expect(screen.getByText(/no timer · nothing saved/)).toBeTruthy()
    expect(screen.queryByLabelText('Correct')).toBeNull()

    fireEvent.click(screen.getByText('3/4'))
    fireEvent.click(screen.getByRole('button', { name: 'Check my answers' }))
    expect(screen.getByText('1 of 2 right')).toBeTruthy()
    expect(screen.getAllByLabelText('Correct').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // Escape (the Android back button sends it) closes it too, and the
    // button that opened it has the focus again.
    const opener = screen.getByRole('button', { name: 'Try it as a learner' })
    fireEvent.click(opener)
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it('says so when the questions cannot be read', async () => {
    readQuestions = []
    render(<TeacherQuizTools quizId="q1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Download quiz (PDF)' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toMatch(/Couldn't load this quiz's questions/)
    expect(downloadNoteQuizPdf).not.toHaveBeenCalled()
  })

  it('renders nothing without a quiz id', () => {
    const { container } = render(<TeacherQuizTools quizId="" />)
    expect(container.innerHTML).toBe('')
  })
})
