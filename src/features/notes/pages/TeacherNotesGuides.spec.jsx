/**
 * /teacher/notes-guides — learner notes beside a Teacher's Guide.
 *
 * Pinned here:
 *   • a topic with a guide opens on the Teacher's Guide, and the Learner
 *     Notes tab shows the learner note itself;
 *   • a topic with no guide yet says so and shows the note, rather than an
 *     empty guide;
 *   • only reader-format notes are listed (the learner hub's rule), in
 *     topic order, plus a teacher-only topic for each held guide (its note
 *     is not in the reader format), marked as not open to learners;
 *   • the note's practice quiz is offered to teachers as printable PDFs
 *     (TeacherQuizTools), never as the learner's timed "Take the quiz" link;
 *   • the Page picker (Plain / Lines / Squares) starts on Lines and sets the
 *     paper of both tabs, through the learner reader's own page setting.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import seed from '../seed/grade7Seed.json'

let notes = []
vi.mock('../lib/firestore', () => ({
  fetchLearnerNotes: vi.fn(async () => notes),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../hooks/useFirestore', () => ({
  useFirestore: () => ({ getQuizById: vi.fn(async () => null), getQuestions: vi.fn(async () => []) }),
}))
vi.mock('../../../utils/teacherLibraryService', () => ({ isFreePlanTeacher: () => false }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { role: 'teacher' }, isAdmin: false }),
}))

import TeacherNotesGuides from './TeacherNotesGuides'
import { fetchLearnerNotes } from '../lib/firestore'

const seedNote = (key) => seed.notes.find((n) => n.seedKey === key)
const asDoc = (key, id) => ({ id, ...seedNote(key), isPublished: true })
// The seed links its quiz by bank key; an imported note carries the quiz id.
// Every seed note now has a guide, so a note with none is a seed note under a new key.
const asUnguidedDoc = (key, id) => ({ ...asDoc(key, id), seedKey: 'g7_no_guide_yet' })
const withQuiz = (doc) => ({
  ...doc,
  blocks: doc.blocks.map((b) => (b.type === 'quiz' ? { ...b, quizId: 'quiz-democracy', quizTitle: 'Democracy Quiz' } : b)),
})

function renderPage() {
  return render(<MemoryRouter><TeacherNotesGuides /></MemoryRouter>)
}

describe('TeacherNotesGuides', () => {
  beforeEach(() => {
    // The Page picker is a device setting; start every test on the default.
    window.localStorage.clear()
    notes = [
      asDoc('g7sci_ss_1_1', 'democracy'),
      { id: 'flat', title: '0.1 Old flat note', subject: 'Social Studies', grade: '7', blocks: [{ type: 'paragraph', text: 'old' }] },
    ]
  })

  it('opens a topic that has a guide on the Teacher\'s Guide', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: '1.1 What is Democracy?' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Teacher\'s Guide' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('Lesson plan, period by period')).toBeTruthy()
    expect(screen.getByText('Rule by the people')).toBeTruthy()
    expect(screen.getByText('Background for you')).toBeTruthy()
  })

  it('moves between periods and shows every quiz answer', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    fireEvent.click(screen.getByRole('tab', { name: 'Period 2' }))
    expect(screen.getByText('Elections and leaders')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'All answers' }))
    expect(screen.getByText('Practice quiz (12 questions)')).toBeTruthy()
  })

  it('shows the learner note on the Learner Notes tab', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    fireEvent.click(screen.getByRole('tab', { name: 'Learner Notes' }))
    expect(screen.queryByText('Lesson plan, period by period')).toBeNull()
    expect(screen.getAllByText(/Two types of democracy/).length).toBeGreaterThan(0)
  })

  it('lays the learner note on the reader\'s ruled paper, in the workspace\'s light look', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    fireEvent.click(screen.getByRole('tab', { name: 'Learner Notes' }))
    const paper = screen.getByTestId('note-paper')
    // The learner reader's own classes, so its rules draw the lines.
    expect(paper.className).toContain('lhx-note-body')
    expect(paper.className).toContain('rp-page-lines')
    // A light workspace keeps the note light whatever the reading theme is.
    expect(paper.closest('.lhx').className).toContain('lhx-day')
  })

  it('does not offer a Teacher\'s Guide tab that has nothing behind it', async () => {
    notes = [asUnguidedDoc('g7sci_n_2_1', 'diseases')]
    renderPage()
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Teacher\'s Guide' }).disabled).toBe(true))
    expect(screen.getByRole('tab', { name: 'Learner Notes' }).getAttribute('aria-selected')).toBe('true')
  })

  it('lists reader-format notes only', async () => {
    renderPage()
    const nav = await screen.findByRole('navigation', { name: 'Topics' })
    // The section number sits in its own column, so the row is found by its
    // accessible name, which is the whole title.
    expect(within(nav).getByRole('button', { name: /^1\.1 What is Democracy\?/ })).toBeTruthy()
    expect(within(nav).queryByRole('button', { name: /Old flat note/ })).toBeNull()
  })

  it('lists a held guide\'s topic, says learners cannot open it, and does not open on it', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    fireEvent.click(screen.getByRole('button', { name: 'Integrated Science' }))
    const nav = await screen.findByRole('navigation', { name: 'Topics' })
    fireEvent.click(within(nav).getByRole('button', { name: /^5\.3 Lightning, with Teacher's Guide, not open to learners yet$/ }))
    expect(await screen.findByRole('heading', { name: '5.3 Lightning' })).toBeTruthy()
    expect(screen.getByRole('note').textContent).toMatch(/Learners can't open this note/)
    expect(screen.getByRole('tab', { name: 'Teacher\'s Guide' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('button', { name: 'Read the first version of the note' })).toBeTruthy()
    // The first version of the note, from the bundle, with no quiz button.
    fireEvent.click(screen.getByRole('tab', { name: 'Learner Notes' }))
    expect(screen.getAllByText(/lightning arrester/i).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Download quiz (PDF)' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Take the/ })).toBeNull()
  })

  it('says the guide is coming when a topic has none', async () => {
    notes = [asUnguidedDoc('g7sci_n_2_1', 'diseases')]
    renderPage()
    await waitFor(() => expect(screen.getByText(/Teacher's Guide for this topic is coming/)).toBeTruthy())
    expect(screen.queryByText('Lesson plan, period by period')).toBeNull()
  })

  it('gives teachers printable quiz PDFs instead of the timed quiz link', async () => {
    notes = [withQuiz(asDoc('g7sci_ss_1_1', 'democracy'))]
    renderPage()
    await screen.findByText('Rule by the people')
    // Beside the guide …
    expect(screen.getByRole('button', { name: 'Download quiz (PDF)' })).toBeTruthy()
    // … and in place of the learner's button on the Learner Notes tab.
    fireEvent.click(screen.getByRole('tab', { name: 'Learner Notes' }))
    expect(screen.getByRole('button', { name: 'Download answer key (PDF)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try it as a learner' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Take the/ })).toBeNull()
  })

  it('starts both tabs on lined paper, like the learner reader', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    const picker = screen.getByRole('radiogroup', { name: 'Page' })
    expect(within(picker).getByRole('radio', { name: 'Lines' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('guide-paper').getAttribute('data-paper')).toBe('lines')
  })

  it('changes the paper of both tabs from the Page picker, and remembers it', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    const picker = screen.getByRole('radiogroup', { name: 'Page' })

    fireEvent.click(within(picker).getByRole('radio', { name: 'Squares' }))
    expect(screen.getByTestId('guide-paper').getAttribute('data-paper')).toBe('squares')
    fireEvent.click(screen.getByRole('tab', { name: 'Learner Notes' }))
    expect(screen.getByTestId('note-paper').className).toContain('rp-page-squares')

    fireEvent.click(within(picker).getByRole('radio', { name: 'Plain' }))
    expect(screen.queryByTestId('note-paper')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Teacher\'s Guide' }))
    expect(screen.getByTestId('guide-paper').getAttribute('data-paper')).toBe('plain')

    // The learner reader's own setting, kept on this device.
    expect(JSON.parse(window.localStorage.getItem('zx:noteReading')).page).toBe('plain')
  })

  it('says the notes could not load, and Try again loads them', async () => {
    fetchLearnerNotes.mockRejectedValueOnce(new Error('offline'))
    renderPage()
    expect(await screen.findByText(/Notes could not load/)).toBeTruthy()
    expect(screen.queryByText(/No notes for Grade/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: '1.1 What is Democracy?' })).toBeTruthy()
    expect(screen.queryByText(/Notes could not load/)).toBeNull()
  })
})
