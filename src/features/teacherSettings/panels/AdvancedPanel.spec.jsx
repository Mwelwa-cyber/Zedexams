import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

let mockProfile
const updateProfileFields = vi.fn(async () => {})
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: mockProfile, updateProfileFields, isAdminOnly: false }),
}))
// The shell reads route/auth chrome that is not under test here.
vi.mock('../components/SettingsDetailShell', () => ({
  default: ({ children, saveBar }) => (
    <div>
      {children}
      <button type="button" onClick={saveBar.onSave} disabled={saveBar.disabled}>save</button>
    </div>
  ),
}))

import AdvancedPanel from './AdvancedPanel'

const renderPanel = () => render(<MemoryRouter><AdvancedPanel /></MemoryRouter>)
const sw = () => screen.getByRole('switch', { name: 'Autosave drafts' })

beforeEach(() => {
  vi.clearAllMocks()
  mockProfile = { teacherPreferences: {} }
})

describe('AdvancedPanel — Autosave drafts', () => {
  it('is a real switch, ON by default, and no longer a "Soon" row', () => {
    renderPanel()
    expect(sw().getAttribute('aria-checked')).toBe('true')
    // The other three really are still roadmap items.
    expect(screen.getAllByText('Soon')).toHaveLength(3)
    expect(screen.queryByText('Keep studio work-in-progress saved automatically')).toBeNull()
  })

  it('reflects a stored "off"', () => {
    mockProfile = { teacherPreferences: { advanced: { autosave: false } } }
    renderPanel()
    expect(sw().getAttribute('aria-checked')).toBe('false')
  })

  it('save is disabled until the switch changes, then writes ONLY that field', async () => {
    mockProfile = {
      teacherPreferences: {
        ai: { planDetail: 'detailed' },
        advanced: { defaultDownloadFormat: 'both' },
      },
    }
    renderPanel()
    expect(screen.getByText('save').disabled).toBe(true)

    fireEvent.click(sw())
    expect(sw().getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByText('save'))

    await waitFor(() => expect(updateProfileFields).toHaveBeenCalledTimes(1))
    const { teacherPreferences } = updateProfileFields.mock.calls[0][0]
    expect(teacherPreferences.advanced.autosave).toBe(false)
    // Neighbouring settings survive the merge.
    expect(teacherPreferences.advanced.defaultDownloadFormat).toBe('both')
    expect(teacherPreferences.ai.planDetail).toBe('detailed')
  })

  it('links to the saved-drafts page that actually exists', () => {
    renderPanel()
    expect(screen.getByRole('link', { name: /saved drafts/i }).getAttribute('href')).toBe('/teacher/drafts')
  })
})
