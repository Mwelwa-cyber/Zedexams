import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import SbaCurriculumSwitch from './SbaCurriculumSwitch.jsx'
import { useSbaCurriculum } from '../../../hooks/useSbaCurriculum'

// The curriculum hook scopes its saved choice to the signed-in teacher.
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'uid1' } }) }))

function Harness() {
  const { curriculum, setCurriculum, autoOld, config } = useSbaCurriculum()
  const { search } = useLocation()
  return (
    <>
      <SbaCurriculumSwitch curriculum={curriculum} onChange={setCurriculum} autoOld={autoOld} />
      <output data-testid="grades">{config.grades.map((g) => g.value).join(',')}</output>
      <output data-testid="search">{search}</output>
    </>
  )
}

const renderAt = (url = '/') => render(<MemoryRouter initialEntries={[url]}><Harness /></MemoryRouter>)

describe('SbaCurriculumSwitch + useSbaCurriculum', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to the new curriculum (Grades 4–5)', () => {
    renderAt()
    expect(screen.getByRole('radio', { name: /New curriculum/i })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('grades').textContent).toBe('G4,G5')
  })

  it('honours ?curriculum=obc from the URL', () => {
    renderAt('/?curriculum=obc')
    expect(screen.getByRole('radio', { name: /Old curriculum/i })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('grades').textContent).toBe('G5,G6,G7')
  })

  it('switching updates the grades, the URL and the remembered choice', () => {
    renderAt()
    fireEvent.click(screen.getByRole('radio', { name: /Old curriculum/i }))
    expect(screen.getByTestId('grades').textContent).toBe('G5,G6,G7')
    expect(screen.getByTestId('search').textContent).toBe('?curriculum=obc')
    expect(localStorage.getItem('examprep:sba:curriculum:uid1')).toBe('obc')
  })

  it('falls back to the remembered choice when the URL has none', () => {
    localStorage.setItem('examprep:sba:curriculum:uid1', 'obc')
    renderAt()
    expect(screen.getByTestId('grades').textContent).toBe('G5,G6,G7')
  })

  it('ignores a bad ?curriculum= value', () => {
    renderAt('/?curriculum=nonsense')
    expect(screen.getByTestId('grades').textContent).toBe('G4,G5')
  })

  it('lands a teacher with old drafts and no saved choice on the old curriculum, and says why', () => {
    localStorage.setItem('examprep:sba-tracker:draft:uid1:mathematics:G5', '{}')
    renderAt()
    expect(screen.getByTestId('grades').textContent).toBe('G5,G6,G7')
    expect(screen.getByText(/earlier SBA work/i)).toBeInTheDocument()
  })

  it('does not treat new-curriculum drafts as old work', () => {
    localStorage.setItem('examprep:sba-tracker:draft:cbc:uid1:mathematics:G4', '{}')
    renderAt()
    expect(screen.getByTestId('grades').textContent).toBe('G4,G5')
    expect(screen.queryByText(/earlier SBA work/i)).not.toBeInTheDocument()
  })

  it('spots old-curriculum sheets saved by the Draft Manager', () => {
    localStorage.setItem('examprep:draft:sba_tracker:uid1:sba_tracker-mathematics-G6', '{}')
    renderAt()
    expect(screen.getByTestId('grades').textContent).toBe('G5,G6,G7')
    expect(screen.getByText(/earlier SBA work/i)).toBeInTheDocument()
  })

  it('does not treat new-curriculum Draft Manager sheets as old work', () => {
    localStorage.setItem('examprep:draft:sba_planner:uid1:sba_planner-cbc-mathematics-G4', '{}')
    renderAt()
    expect(screen.getByTestId('grades').textContent).toBe('G4,G5')
    expect(screen.queryByText(/earlier SBA work/i)).not.toBeInTheDocument()
  })

  it('an explicit choice beats old drafts, and the note goes away', () => {
    localStorage.setItem('examprep:sba-planner:draft:uid1:english:G6', '{}')
    renderAt()
    fireEvent.click(screen.getByRole('radio', { name: /New curriculum/i }))
    expect(screen.getByTestId('grades').textContent).toBe('G4,G5')
    expect(screen.queryByText(/earlier SBA work/i)).not.toBeInTheDocument()
  })

  it('can be disabled while a save is running', () => {
    render(<SbaCurriculumSwitch curriculum="cbc" onChange={() => {}} disabled />)
    expect(screen.getByRole('radio', { name: /Old curriculum/i })).toBeDisabled()
    expect(screen.getByText(/Saving to your library/i)).toBeInTheDocument()
  })
})
