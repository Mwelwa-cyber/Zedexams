import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

let auth = {}
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => false }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../hooks/useStudioAvailability', () => ({
  default: () => ({ isAvailable: (tool) => !['worksheet', 'flashcards'].includes(tool) }),
}))
const { view } = vi.hoisted(() => ({ view: (name) => () => name }))
vi.mock('../../../features/lessonPlanStudio', () => ({ LessonPlanView: view('plan') }))
vi.mock('../components/LessonPlanOfficialTable', () => ({ default: view('plan table') }))
vi.mock('../../../features/worksheet', () => ({ WorksheetView: view('worksheet') }))
vi.mock('../../../features/schemeOfWork', () => ({ SchemeOfWorkView: view('scheme') }))
vi.mock('../../../features/weeklyForecast', () => ({ WeeklyForecastView: view('forecast') }))
vi.mock('../../../features/recordOfWork', () => ({ RecordOfWorkView: view('record') }))
vi.mock('../../../features/markSchedule', () => ({ MarkScheduleView: view('marks') }))
vi.mock('../../../features/flashcards', () => ({ FlashcardsView: view('cards') }))
vi.mock('../components/TestPaperOfficial', () => ({ default: view('paper') }))

import TeachersLanding from './TeachersLanding'

function show(role) {
  auth = role ? { currentUser: { uid: 'u' }, userProfile: { role } } : { currentUser: null, userProfile: null }
  return render(<MemoryRouter><TeachersLanding /></MemoryRouter>)
}

describe('/teachers', () => {
  it('marks the samples the Free plan does not open, and no others', async () => {
    show()
    const tag = () => screen.queryByText('In the free trial, Pro and Max')
    const marked = []
    for (const tab of screen.getAllByRole('tab')) {
      await userEvent.click(tab)
      if (tag()) marked.push(tab.id.replace('sample-tab-', ''))
    }
    expect(marked.length).toBe(3)
    expect(screen.getAllByRole('tab').length).toBeGreaterThan(3)
  })

  it('opens the tools for a signed-in teacher instead of sign-up', () => {
    show('teacher')
    const open = screen.getAllByRole('link', { name: 'Open my tools' })
    expect(open).toHaveLength(3)
    for (const link of open) expect(link).toHaveAttribute('href', '/teacher')
    expect(screen.queryByRole('link', { name: 'Start free' })).toBeNull()
  })

  it('offers a signed-in learner no teacher button', () => {
    show('learner')
    expect(screen.queryByRole('link', { name: /Open my tools|Start free|Create your first/ })).toBeNull()
  })

  it('goes back to the top of the sample when it is closed again', async () => {
    const into = vi.fn()
    Element.prototype.scrollIntoView = into
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Show the full document' }))
    expect(into).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Collapse' }))
    await vi.waitFor(() => expect(into).toHaveBeenCalledOnce())
    expect(into.mock.contexts[0].id).toBe('sample-panel')
  })
})
