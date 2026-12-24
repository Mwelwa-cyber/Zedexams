import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

let mockProfile
const updateProfileFields = vi.fn(async () => {})
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: mockProfile, updateProfileFields, isAdminOnly: false }),
}))
const takeDownSharedPlans = vi.fn(async () => {})
vi.mock('../../../utils/lessonPlanSharing', () => ({ takeDownSharedPlans: () => takeDownSharedPlans() }))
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

describe('AdvancedPanel — Share my lesson plans as templates', () => {
  const shareSwitch = () => screen.getByRole('switch', { name: 'Share my lesson plans as templates' })
  const turnOffAndSave = () => {
    fireEvent.click(shareSwitch())
    fireEvent.click(screen.getByText('save'))
  }

  it('is on by default and says what is left out', () => {
    renderPanel()
    expect(shareSwitch().getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/Your name, school and private notes are left out/)).toBeTruthy()
  })

  it('reflects a stored "off", also when the account loads after the page', () => {
    mockProfile = null
    const { rerender } = renderPanel()
    mockProfile = { teacherPreferences: {}, shareLessonPlans: false }
    rerender(<MemoryRouter><AdvancedPanel /></MemoryRouter>)
    expect(shareSwitch().getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('save').disabled).toBe(true)
  })

  it('turning it off saves only that choice, then takes the shared copies down', async () => {
    renderPanel()
    turnOffAndSave()
    expect(await screen.findByText('Your shared copies have been taken down.')).toBeTruthy()
    expect(updateProfileFields).toHaveBeenCalledWith({ shareLessonPlans: false })
    expect(takeDownSharedPlans).toHaveBeenCalledTimes(1)
  })

  it('says so when the copies could not be taken down yet, and can try again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    takeDownSharedPlans.mockRejectedValueOnce(new Error('offline'))
    renderPanel()
    turnOffAndSave()
    const again = await screen.findByRole('button', { name: 'try again now' })
    expect(screen.getByText(/They come down the next time you save a lesson plan/)).toBeTruthy()
    fireEvent.click(again)
    expect(await screen.findByText('Your shared copies have been taken down.')).toBeTruthy()
  })

  it('takes nothing down when the choice was not saved, or when it is turned on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    updateProfileFields.mockRejectedValueOnce(new Error('no'))
    const { unmount } = renderPanel()
    turnOffAndSave()
    await waitFor(() => expect(updateProfileFields).toHaveBeenCalledTimes(1))
    unmount()
    mockProfile = { teacherPreferences: {}, shareLessonPlans: false }
    renderPanel()
    turnOffAndSave() // a tap: off to on
    await waitFor(() => expect(updateProfileFields).toHaveBeenLastCalledWith({ shareLessonPlans: true }))
    expect(takeDownSharedPlans).not.toHaveBeenCalled()
  })
})
