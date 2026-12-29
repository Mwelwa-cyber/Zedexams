import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Navigate, Routes, Route } from 'react-router-dom'

vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))

import { useAuth } from '../../contexts/AuthContext'
import AdminMfaGate from './AdminMfaGate'

// Render the gate at a given path, with a visible target for the setup route so
// we can assert a redirect actually happened.
function renderAt(path, auth) {
  useAuth.mockReturnValue(auth)
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminMfaGate><div>ADMIN CONTENT</div></AdminMfaGate>} />
        <Route path="/admin/security/mfa-setup" element={<AdminMfaGate><div>SETUP PAGE</div></AdminMfaGate>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('AdminMfaGate', () => {
  it('renders admin content for an admin WITH MFA', () => {
    renderAt('/admin', { mfaEnrolled: true })
    expect(screen.getByText('ADMIN CONTENT')).toBeInTheDocument()
  })

  it('redirects an admin WITHOUT MFA to the setup page', () => {
    renderAt('/admin', { mfaEnrolled: false })
    expect(screen.queryByText('ADMIN CONTENT')).not.toBeInTheDocument()
    expect(screen.getByText('SETUP PAGE')).toBeInTheDocument()
  })

  it('waits, and opens nothing, while it is not known whether MFA is on', () => {
    renderAt('/admin', { mfaEnrolled: false, mfaUnknown: true })
    expect(screen.getByText('Checking your sign-in…')).toBeInTheDocument()
    expect(screen.queryByText('ADMIN CONTENT')).not.toBeInTheDocument()
    expect(screen.queryByText('SETUP PAGE')).not.toBeInTheDocument()
  })

  it('offers Try again when the answer does not come', () => {
    vi.useFakeTimers()
    try {
      renderAt('/admin', { mfaEnrolled: false, mfaUnknown: true })
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
      act(() => { vi.advanceTimersByTime(8_000) })
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does NOT loop on the setup route: renders it even without MFA', () => {
    renderAt('/admin/security/mfa-setup', { mfaEnrolled: false })
    expect(screen.getByText('SETUP PAGE')).toBeInTheDocument()
  })

  // The retired /admin/generate/* studio copies are redirects to the teacher
  // studios now (App.jsx), and the teacher route checks only the role. So the
  // gate wrapped around the redirect is what still stops an admin who has not
  // enrolled MFA at those addresses — it must decide BEFORE the redirect fires.
  function renderRedirectAt(auth) {
    useAuth.mockReturnValue(auth)
    return render(
      <MemoryRouter initialEntries={['/admin/generate/notes']}>
        <Routes>
          <Route
            path="/admin/generate/notes"
            element={<AdminMfaGate><Navigate to="/teacher/generate/notes" replace /></AdminMfaGate>}
          />
          <Route path="/teacher/generate/notes" element={<div>TEACHER STUDIO</div>} />
          <Route path="/admin/security/mfa-setup" element={<div>SETUP PAGE</div>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('stops an admin WITHOUT MFA before a redirect it wraps can fire', () => {
    renderRedirectAt({ mfaEnrolled: false })
    expect(screen.getByText('SETUP PAGE')).toBeInTheDocument()
    expect(screen.queryByText('TEACHER STUDIO')).not.toBeInTheDocument()
  })

  it('lets an admin WITH MFA through the redirect it wraps', () => {
    renderRedirectAt({ mfaEnrolled: true })
    expect(screen.getByText('TEACHER STUDIO')).toBeInTheDocument()
  })
})
