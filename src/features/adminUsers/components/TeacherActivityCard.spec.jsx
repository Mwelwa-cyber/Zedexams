import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const loadTeacherActivity = vi.fn()
vi.mock('../services/teacherActivity', () => ({ loadTeacherActivity: (...a) => loadTeacherActivity(...a) }))
vi.mock('../../../utils/teacherLibraryService', () => ({
  TOOL_META: { scheme_of_work: { label: 'Scheme of Work' } },
}))
vi.mock('../../../utils/adminGenerationsService', () => ({ TOOL_META: {} }))

import TeacherActivityCard from './TeacherActivityCard'

const now = Date.now()
const ts = (ms) => ({ toMillis: () => ms })

function show() {
  return render(<MemoryRouter><TeacherActivityCard uid="t-1" /></MemoryRouter>)
}

describe('TeacherActivityCard', () => {
  beforeEach(() => loadTeacherActivity.mockReset())

  it('shows what the teacher made, links each item, and their sign-ins', async () => {
    loadTeacherActivity.mockResolvedValue({
      generations: [
        { id: 'g1', tool: 'scheme_of_work', createdAt: ts(now - 60_000), inputs: { subject: 'English', grade: 'G5' } },
        { id: 'g2', tool: 'scheme_of_work', createdAt: ts(now - 120_000) },
      ],
      sessions: [{ id: 's1', signedInAt: now - 30 * 60_000, lastSeenAt: now - 60_000 }],
      registers: [],
      errors: [],
    })
    show()
    await waitFor(() => expect(screen.getByTestId('teacher-activity')).toBeInTheDocument())
    expect(loadTeacherActivity).toHaveBeenCalledWith('t-1')
    expect(screen.getByTestId('teacher-activity-verdict')).toHaveTextContent('Using ZedExams')
    expect(screen.getByText('Scheme of Work × 2')).toBeInTheDocument()
    expect(screen.getByText('English · G5').closest('a')?.getAttribute('href')).toBe('/admin/generations/g1')
    expect(screen.getByText('Times signed in').nextSibling).toHaveTextContent('1')
    // The one "last signed in" is on the Account record card; two could disagree.
    expect(screen.queryByText('Last signed in')).not.toBeInTheDocument()
    expect(screen.getByText('Not used')).toBeInTheDocument()
  })

  it('a teacher with nothing on record says so', async () => {
    loadTeacherActivity.mockResolvedValue({ generations: [], sessions: [], registers: [], errors: [] })
    show()
    await waitFor(() => expect(screen.getByTestId('teacher-activity-verdict')).toHaveTextContent('No activity on record yet'))
    expect(screen.getByText('None recorded')).toBeInTheDocument()
  })

  it('a source that failed reads as not loaded, not as zero', async () => {
    loadTeacherActivity.mockResolvedValue({ generations: [], sessions: [], registers: [], errors: ['generations'] })
    show()
    await waitFor(() => expect(screen.getByText('Could not load')).toBeInTheDocument())
  })
})
