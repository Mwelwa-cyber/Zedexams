import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SbaHub from './SbaHub.jsx'

const teaching = vi.hoisted(() => ({ value: { loading: false, profile: {}, assignments: [], context: {} } }))
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => teaching.value }))
// The curriculum hook scopes its saved choice to the signed-in teacher.
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'uid1' } }) }))

const renderHub = () => render(<MemoryRouter><SbaHub /></MemoryRouter>)

describe('SbaHub level switch', () => {
  it('opens on Secondary for a teacher whose classes are all Forms', () => {
    teaching.value = {
      loading: false, profile: {}, context: {},
      assignments: [{ id: 'a', isActive: true, grade: 'G9', subject: 'english', curriculumType: 'cbc' }],
    }
    renderHub()
    expect(screen.getByRole('tab', { name: /Secondary/ }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('tab', { name: /Primary/ }))
    expect(screen.getByRole('link', { name: /Keep SBA marks in your Class List/ }).getAttribute('href')).toBe('/teacher/register')
    teaching.value = { loading: false, profile: {}, assignments: [], context: {} }
  })

  it('opens on Primary and shows the Grades 5–7 workflow, not the Forms table', () => {
    renderHub()
    expect(screen.getByRole('tab', { name: /Primary/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(/How primary SBA works/)).toBeTruthy()
    expect(screen.queryByText(/Open the Secondary SBA Studio/)).toBeNull()
  })

  it('the Secondary tab shows the Forms table and links to its studio', () => {
    renderHub()
    fireEvent.click(screen.getByRole('tab', { name: /Secondary/ }))
    expect(screen.queryByText(/How primary SBA works/)).toBeNull()
    const link = screen.getByRole('link', { name: /Open the Secondary SBA Studio/ })
    expect(link.getAttribute('href')).toBe('/teacher/generate/sba-secondary')
    expect(screen.getByText('English Language')).toBeTruthy()
  })
})
