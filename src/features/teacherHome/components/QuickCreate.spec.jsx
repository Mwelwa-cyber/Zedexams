import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import QuickCreate from './QuickCreate'
import { capture } from '../../../utils/analytics'

// Every teacher navigation surface now asks studioAvailability which studios
// are on offer, and that reads settings/global. Stubbed to the LAUNCH state
// (no flags set; Rubric retired; Worksheets, Notes, Homework and Flashcards
// removed from the teacher tools).
vi.mock('../../../contexts/PlatformSettingsContext', () => ({
  usePlatformSettings: () => ({ settings: { featureFlags: {} }, loaded: true, live: true }),
}))

vi.mock('../../../utils/analytics', () => ({ capture: vi.fn() }))

describe('QuickCreate', () => {
  it('renders the primary actions routed to the studios still offered', () => {
    render(
      <MemoryRouter>
        <QuickCreate />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: /lesson plan/i }))
      .toHaveAttribute('href', '/teacher/lesson-plans/new')
    expect(screen.getByRole('link', { name: /weekly forecast/i }))
      .toHaveAttribute('href', '/teacher/generate/weekly-forecast')
    expect(screen.getByRole('link', { name: /assessment paper/i }))
      .toHaveAttribute('href', '/teacher/assessment-papers/new')
    // Worksheets and Homework were taken off the teacher tools (2026-12), so
    // neither card shows and the row is three.
    expect(screen.queryByRole('link', { name: /homework/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /worksheet/i })).toBeNull()
    expect(screen.getAllByRole('link')).toHaveLength(3)
  })

  it('keeps Worksheets hidden even with the old flag on', async () => {
    // Re-imported under a settings stub with the old flag SET (it is still on
    // in production settings): the switch no longer brings the studio back.
    vi.resetModules()
    vi.doMock('../../../contexts/PlatformSettingsContext', () => ({
      usePlatformSettings: () => ({
        settings: { featureFlags: { worksheetStudioEnabled: true } },
        loaded: true,
        live: true,
      }),
    }))
    const { default: FlaggedQuickCreate } = await import('./QuickCreate')
    render(
      <MemoryRouter>
        <FlaggedQuickCreate />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('link', { name: /worksheet/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /^homework/i })).toBeNull()
    expect(screen.getAllByRole('link')).toHaveLength(3)
    vi.doUnmock('../../contexts/PlatformSettingsContext')
    vi.resetModules()
  })

  it('"View all teacher tools" scrolls to the workspace and moves focus to its heading', () => {
    const scrollIntoView = vi.fn()
    window.HTMLElement.prototype.scrollIntoView = scrollIntoView
    render(
      <MemoryRouter>
        <div>
          <QuickCreate />
          <div id="teacher-workspace">
            <h2 id="teacher-workspace-title" tabIndex={-1}>Teacher Workspace</h2>
          </div>
        </div>
      </MemoryRouter>,
    )
    const btn = screen.getByRole('button', { name: /view all teacher tools/i })
    fireEvent.click(btn)
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(document.activeElement).toBe(document.getElementById('teacher-workspace-title'))
    // No #hash is written into the URL.
    expect(window.location.hash).toBe('')
    expect(capture).toHaveBeenCalledWith('teacher_workspace_expanded', { from: 'quick-create' })
  })

  it('tracks card selections', () => {
    render(
      <MemoryRouter>
        <QuickCreate />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('link', { name: /weekly forecast/i }))
    expect(capture).toHaveBeenCalledWith('quick_create_selected', { tool: 'weekly_focus' })
  })

  it('shows a short description on every card', () => {
    render(
      <MemoryRouter>
        <QuickCreate />
      </MemoryRouter>,
    )
    expect(screen.getByText(/teaching stages, resources and assessment/i)).toBeInTheDocument()
    expect(screen.getByText(/from your scheme of work and timetable/i)).toBeInTheDocument()
    expect(screen.getByText(/tests, mock exams and formal examinations/i)).toBeInTheDocument()
    expect(screen.queryByText(/model answers and marking guidance/i)).not.toBeInTheDocument()
  })
})
