import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useSbaCurriculum } from './useSbaCurriculum'

let mockUid = 'teacher-a'
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: mockUid ? { uid: mockUid } : null }),
}))

function Harness() {
  const { curriculum, setCurriculum, autoOld } = useSbaCurriculum()
  return (
    <>
      <output data-testid="cur">{curriculum}{autoOld ? ':auto' : ''}</output>
      <button type="button" onClick={() => setCurriculum('obc')}>pick old</button>
    </>
  )
}
const show = () => render(<MemoryRouter><Harness /></MemoryRouter>)

describe('useSbaCurriculum — per-teacher', () => {
  beforeEach(() => { localStorage.clear(); mockUid = 'teacher-a' })

  it("one teacher's choice is not inherited by the next teacher on the device", () => {
    const first = show()
    fireEvent.click(screen.getByText('pick old'))
    expect(screen.getByTestId('cur').textContent).toBe('obc')
    first.unmount()

    mockUid = 'teacher-b'
    show()
    expect(screen.getByTestId('cur').textContent).toBe('cbc')
  })

  it('remembers the same teacher across visits', () => {
    const first = show()
    fireEvent.click(screen.getByText('pick old'))
    first.unmount()
    show()
    expect(screen.getByTestId('cur').textContent).toBe('obc')
  })

  it("another teacher's old drafts do not pull this teacher to the old curriculum", () => {
    localStorage.setItem('examprep:draft:sba_tracker:teacher-a:sba_tracker-mathematics-G5', '{}')
    mockUid = 'teacher-b'
    show()
    expect(screen.getByTestId('cur').textContent).toBe('cbc')
  })

  it("this teacher's own old drafts still land them on the old curriculum", () => {
    localStorage.setItem('examprep:draft:sba_tracker:teacher-a:sba_tracker-mathematics-G5', '{}')
    show()
    expect(screen.getByTestId('cur').textContent).toBe('obc:auto')
  })
})
