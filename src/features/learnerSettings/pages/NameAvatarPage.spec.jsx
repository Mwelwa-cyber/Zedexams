/**
 * Name & avatar — the promises this screen makes.
 *
 * The one that matters most is the negative: this page holds a live preview,
 * a picture and two name fields, and NOTHING ELSE. It replaced a screen that
 * also carried invoices, payment history, a plan, an email, a school, a class,
 * a grade, a date of birth, a gender and an irreversible delete button — which
 * is how a child looking to change their nickname ended up somewhere they
 * could delete their account. A test that no currency and no delete control is
 * on this page is what stops that being reassembled.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../../../firebase/config', () => ({ default: {}, auth: {}, db: {} }))

let profile
let updateProfileFields
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { uid: 'u1', email: 'lydia@example.com' },
    userProfile: profile,
    updateProfileFields,
  }),
}))

vi.mock('../../../hooks/useLearnerStats', () => ({
  default: () => ({ stats: { currentStreak: 12, lastActivityDate: new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10) }, level: 3 }),
}))

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))

import NameAvatarPage from './NameAvatarPage'

const renderPage = () => render(
  <MemoryRouter><NameAvatarPage /></MemoryRouter>,
)

beforeEach(() => {
  profile = {
    uid: 'u1',
    role: 'learner',
    grade: 7,
    displayName: 'Lydia Banda',
    preferredName: 'Lydia',
    avatarCharacter: 'questioner',
    avatarPhotoUrl: '',
  }
  updateProfileFields = vi.fn().mockResolvedValue(undefined)
})

describe('NameAvatarPage', () => {
  it('shows the live preview with the preferred name, grade and streak', () => {
    renderPage()
    const preview = screen.getByTestId('name-avatar-preview')
    expect(preview.textContent).toContain("This is how you'll appear")
    expect(preview.textContent).toContain('Lydia')
    expect(preview.textContent).toContain('Grade 7')
    expect(preview.textContent).toContain('12 day streak')
  })

  it('updates the preview as the child types', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText(/What should we call you/i), {
      target: { value: 'Lydie' },
    })
    expect(screen.getByTestId('name-avatar-preview').textContent).toContain('Lydie')
  })

  it('shows the FIRST name in the preview when no preferred name is set, never the surname', () => {
    profile = { ...profile, preferredName: '' }
    renderPage()
    const preview = screen.getByTestId('name-avatar-preview')
    expect(preview.textContent).toContain('Lydia')
    expect(preview.textContent).not.toContain('Banda')
  })

  it('has exactly two name fields and nothing else that collects', () => {
    renderPage()
    const inputs = [...document.querySelectorAll('input')]
      .filter((i) => i.type !== 'file')
    expect(inputs).toHaveLength(2)
    expect(screen.getByLabelText(/What should we call you/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/i)).toBeInTheDocument()
  })

  it('carries no price, no billing and no delete control', () => {
    const { container } = renderPage()
    expect(container.textContent).not.toMatch(/K\s?\d/)
    expect(container.textContent).not.toMatch(/invoice|payment history|subscription/i)
    expect(container.textContent).not.toMatch(/delete/i)
  })

  it('groups avatars by grade and opens on the learner\'s own group', () => {
    renderPage()
    expect(screen.getByRole('tab', { name: 'Junior Scholars' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Exam Candidates' })).toHaveAttribute('aria-selected', 'false')
    // A Grade 7 sees the junior set first — but the senior tab is right there.
    expect(screen.getByRole('button', { name: /Bookworm/ })).toBeInTheDocument()
  })

  it('opens a Grade 11 on Exam Candidates instead', () => {
    profile = { ...profile, grade: 11 }
    renderPage()
    expect(screen.getByRole('tab', { name: 'Exam Candidates' })).toHaveAttribute('aria-selected', 'true')
  })

  it('names every avatar — never a number', () => {
    renderPage()
    const tiles = screen.getAllByRole('button').filter((b) => b.className.includes('lhx-av-tile'))
    expect(tiles.length).toBeGreaterThan(0)
    for (const tile of tiles) {
      expect(tile.textContent.trim().length).toBeGreaterThan(2)
      expect(tile.textContent.trim()).not.toMatch(/^\d/)
    }
  })

  it('offers Save only once a name has changed, then writes only what changed', async () => {
    renderPage()
    expect(screen.queryByRole('button', { name: /Save my name/ })).toBeNull()

    fireEvent.change(screen.getByLabelText(/What should we call you/i), {
      target: { value: 'Lydie' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Save my name/ }))
    expect(updateProfileFields).toHaveBeenCalledWith({ preferredName: 'Lydie' })
    expect(await screen.findByText(/Saved\. This is how you appear now/)).toBeInTheDocument()
  })

  it('takes Save away again when the child undoes their edit', () => {
    renderPage()
    const field = screen.getByLabelText(/What should we call you/i)
    fireEvent.change(field, { target: { value: 'Lydiaa' } })
    expect(screen.getByRole('button', { name: /Save my name/ })).toBeEnabled()
    fireEvent.change(field, { target: { value: 'Lydia' } })
    expect(screen.queryByRole('button', { name: /Save my name/ })).toBeNull()
  })

  it('a picture saves itself on the tap, and Undo puts the old one back', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Bookworm/ }))
    expect(updateProfileFields).toHaveBeenLastCalledWith({ avatarCharacter: 'bookworm', avatarPhotoUrl: '' })
    expect(screen.queryByRole('button', { name: /Save my name/ })).toBeNull()

    expect(await screen.findByText('Picture saved.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(updateProfileFields).toHaveBeenLastCalledWith({ avatarCharacter: 'questioner', avatarPhotoUrl: '' })
    expect(await screen.findByText('Your old picture is back.')).toBeInTheDocument()
  })

  it('a double tap on one picture writes once', () => {
    renderPage()
    const tile = screen.getByRole('button', { name: /Bookworm/ })
    fireEvent.click(tile)
    fireEvent.click(tile)
    expect(updateProfileFields).toHaveBeenCalledTimes(1)
  })

  it('puts the saved picture back, and says so, when the save fails', async () => {
    updateProfileFields.mockRejectedValueOnce(new Error('offline'))
    renderPage()
    const tile = screen.getByRole('button', { name: /Bookworm/ })
    fireEvent.click(tile)
    expect(await screen.findByRole('alert')).toHaveTextContent('Your picture did not save.')
    expect(tile).toHaveAttribute('aria-pressed', 'false')
  })

  it('picking a picture leaves a half-typed name waiting, not saved', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText(/What should we call you/i), { target: { value: 'Ly' } })
    fireEvent.click(screen.getByRole('button', { name: /Bookworm/ }))
    expect(updateProfileFields).toHaveBeenCalledTimes(1)
    expect(updateProfileFields.mock.calls[0][0]).not.toHaveProperty('preferredName')
    expect(screen.getByRole('button', { name: /Save my name/ })).toBeEnabled()
  })

  it('asks before leaving an unsaved name behind; staying is the main button', async () => {
    render(
      <MemoryRouter initialEntries={['/settings/profile']}>
        <Routes>
          <Route path="/settings/profile" element={<NameAvatarPage />} />
          <Route path="/settings" element={<div>SETTINGS</div>} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText(/What should we call you/i), { target: { value: 'Lydie' } })
    fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Leave without saving?')
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    await waitFor(() => expect(screen.getByText('SETTINGS')).toBeInTheDocument())
  })

  it('refuses to save an empty full name, and says why', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: /Save my name/i })).toBeDisabled()
    expect(screen.getByRole('alert').textContent).toMatch(/full name/i)
    expect(updateProfileFields).not.toHaveBeenCalled()
  })

  it('still renders a legacy avatar id rather than an empty circle', () => {
    // `ruby` is from the retired sprite sheet and is on live profiles.
    profile = { ...profile, avatarCharacter: 'ruby' }
    renderPage()
    const imgs = [...document.querySelectorAll('img')]
      .filter((i) => i.getAttribute('src')?.includes('/images/avatars/'))
    expect(imgs.length).toBeGreaterThan(0)
  })
})
