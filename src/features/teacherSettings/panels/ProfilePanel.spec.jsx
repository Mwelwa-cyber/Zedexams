import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ProfilePanel from './ProfilePanel'

const updateProfileFields = vi.fn(() => Promise.resolve())

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    currentUser: { uid: 'uid-1' },
    userProfile: {
      displayName: 'Mahenga Mwelwa',
      email: 'teacher@example.com',
      teacherProfile: { phone: '097 1234567', bio: 'Science teacher.', photoUrl: 'https://x/photo.jpg', photoPath: 'user-branding/uid-1/profile-photo.jpg' },
    },
    updateProfileFields,
  })),
}))

// Photo uploads hit Firebase Storage — out of scope for this panel spec.
vi.mock('../components/fields/PhotoUploadField', () => ({
  default: () => <div data-testid="photo-upload" />,
}))

function renderPanel() {
  return render(
    <MemoryRouter>
      <ProfilePanel />
    </MemoryRouter>,
  )
}

describe('ProfilePanel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('renders the form seeded from the profile, with a read-only email', () => {
    renderPanel()
    expect(screen.getByLabelText(/full name/i)).toHaveValue('Mahenga Mwelwa')
    expect(screen.getByLabelText(/email/i)).toHaveValue('teacher@example.com')
    expect(screen.getByLabelText(/email/i)).toBeDisabled()
    expect(screen.getByTestId('photo-upload')).toBeInTheDocument()
  })

  it('does not ask for a phone number or a biography, which nothing uses', () => {
    renderPanel()
    expect(screen.queryByLabelText(/phone/i)).toBeNull()
    expect(screen.queryByLabelText(/biography/i)).toBeNull()
  })

  it('writes displayName when the name is edited', async () => {
    renderPanel()
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'M. Mwelwa' } })
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => expect(updateProfileFields).toHaveBeenCalledTimes(1))
    // Only the name: the saved phone, biography and photo are left alone.
    expect(updateProfileFields.mock.calls[0][0]).toEqual({ displayName: 'M. Mwelwa' })
  })

  it('keeps what was typed while a slow save was on its way', async () => {
    let answer
    updateProfileFields.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    renderPanel()
    const name = screen.getByLabelText(/full name/i)
    fireEvent.change(name, { target: { value: 'M. Mwelwa' } })
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    fireEvent.change(name, { target: { value: 'M. Mwelwa Banda' } })
    await act(async () => { answer() })
    expect(name).toHaveValue('M. Mwelwa Banda')
  })

  it('shows Save only once something changes', () => {
    renderPanel()
    expect(screen.queryByRole('button', { name: /save changes/i })).toBeNull()
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'M' } })
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()
  })

  it('cannot save an empty name, and says what to do', () => {
    renderPanel()
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: '  ' } })
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled()
    expect(screen.getByText('Type your name to save.')).toBeInTheDocument()
  })
})
