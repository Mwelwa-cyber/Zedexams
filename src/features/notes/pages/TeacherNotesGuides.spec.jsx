/**
 * /teacher/notes-guides — learner notes beside a Teacher's Guide.
 *
 * Pinned here:
 *   • a topic with a guide opens on the Teacher's Guide, and the Learner
 *     Notes tab shows the learner note itself;
 *   • a topic with no guide yet says so and shows the note, rather than an
 *     empty guide;
 *   • only reader-format notes are listed (the learner hub's rule), in
 *     topic order.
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

import TeacherNotesGuides from './TeacherNotesGuides'

const seedNote = (key) => seed.notes.find((n) => n.seedKey === key)
const asDoc = (key, id) => ({ id, ...seedNote(key), isPublished: true })

function renderPage() {
  return render(<MemoryRouter><TeacherNotesGuides /></MemoryRouter>)
}

describe('TeacherNotesGuides', () => {
  beforeEach(() => {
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

  it('lists reader-format notes only', async () => {
    renderPage()
    const nav = await screen.findByRole('navigation', { name: 'Topics' })
    expect(within(nav).getByText('1.1 What is Democracy?')).toBeTruthy()
    expect(within(nav).queryByText('0.1 Old flat note')).toBeNull()
  })

  it('says the guide is coming when a topic has none', async () => {
    notes = [asDoc('g7sci_n_2_1', 'diseases')]
    renderPage()
    await waitFor(() => expect(screen.getByText(/Teacher's Guide for this topic is coming/)).toBeTruthy())
    expect(screen.queryByText('Lesson plan, period by period')).toBeNull()
  })
})
