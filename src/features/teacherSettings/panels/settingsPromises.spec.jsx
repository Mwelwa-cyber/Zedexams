/**
 * Settings pages offer only what does something. Each box or switch named here
 * had nothing behind it: no document printed it, no studio read it, no message
 * was ever sent. A value saved earlier is kept when the page is saved again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SchoolPanel from './SchoolPanel'
import AiPreferencesPanel from './AiPreferencesPanel'
import BrandingPanel from './BrandingPanel'
import SmartDefaultsPanel from './SmartDefaultsPanel'
import ResourcesPanel from './ResourcesPanel'
import NotificationsPanel from './NotificationsPanel'

const auth = vi.hoisted(() => ({ userProfile: {}, updateProfileFields: vi.fn() }))
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'u1' }, ...auth }),
}))
const service = vi.hoisted(() => ({ getSchoolProfileStrict: vi.fn(), saveSchoolProfile: vi.fn() }))
vi.mock('../../../utils/schoolProfileService', () => service)
vi.mock('../lib/uploadBrandingAsset', () => ({ uploadBrandingAsset: vi.fn(), deleteBrandingAssetByPath: vi.fn() }))
vi.mock('../../../services/notifications/fcm', () => ({
  isPushSupported: async () => false, pushPermission: async () => 'default', requestPushPermission: vi.fn(),
  refreshTokenIfGranted: vi.fn(),
}))

const show = (Panel) => render(<MemoryRouter><Panel /></MemoryRouter>)
const saveBar = () => screen.getByRole('button', { name: 'Save Changes' })

beforeEach(() => {
  vi.clearAllMocks()
  auth.userProfile = { school: 'Kabulonga Primary' }
  auth.updateProfileFields.mockResolvedValue()
  service.getSchoolProfileStrict.mockResolvedValue({
    schoolName: 'Kabulonga Primary', province: 'Lusaka', district: 'Lusaka', department: 'Sciences',
    letterheadUrl: 'https://x/head.png', motto: 'Light',
  })
  service.saveSchoolProfile.mockResolvedValue({})
})

describe('Lesson plan length', () => {
  it('is the length the Lesson Plan Studio opens on', async () => {
    auth.userProfile = { teacherPreferences: { lessonPlanFormat: { pageBudget: '1', headerStyle: 'ministry' } } }
    show(AiPreferencesPanel)
    expect(screen.getByRole('radio', { name: /^1 page/ })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: /^No page limit/ }))
    fireEvent.click(saveBar())
    await waitFor(() => expect(auth.updateProfileFields).toHaveBeenCalled())
    const { lessonPlanFormat, ai } = auth.updateProfileFields.mock.calls[0][0].teacherPreferences
    expect(lessonPlanFormat).toMatchObject({ pageBudget: 'none', writingStyle: 'standard', headerStyle: 'ministry' })
    expect(ai).not.toHaveProperty('pageBudget')
  })
})

describe('School', () => {
  it('asks only for details a document prints, and a save leaves the others alone', async () => {
    show(SchoolPanel)
    await waitFor(() => expect(screen.getByLabelText('School name')).toHaveValue('Kabulonga Primary'))
    for (const label of ['School type', 'Province', 'District', 'Department']) {
      expect(screen.queryByLabelText(label)).toBeNull()
    }
    expect(screen.queryByText(/every generated document/)).toBeNull()
    fireEvent.change(screen.getByLabelText('School motto'), { target: { value: 'Work' } })
    fireEvent.click(saveBar())
    await waitFor(() => expect(service.saveSchoolProfile).toHaveBeenCalledWith('u1', { motto: 'Work' }))
    expect(auth.updateProfileFields).not.toHaveBeenCalled()
  })

  it('a cleared school name is cleared on the account too, so it does not come back', async () => {
    show(SchoolPanel)
    await waitFor(() => expect(screen.getByLabelText('School name')).toHaveValue('Kabulonga Primary'))
    fireEvent.change(screen.getByLabelText('School name'), { target: { value: '' } })
    fireEvent.click(saveBar())
    await waitFor(() => expect(auth.updateProfileFields).toHaveBeenCalledWith({ school: '' }))
  })
})

describe('Branding', () => {
  it('offers the logo and not the letterhead no document uses', async () => {
    show(BrandingPanel)
    expect(await screen.findByText('School logo')).toBeInTheDocument()
    expect(screen.queryByText(/letterhead/i)).toBeNull()
  })
})

describe('Smart Defaults and Resources', () => {
  it('offers no homework difficulty, and keeps one saved earlier', async () => {
    auth.userProfile = { teacherPreferences: { ai: { homeworkDifficulty: 'hard', assessmentDifficulty: 'mixed' } } }
    show(SmartDefaultsPanel)
    expect(screen.queryByText(/homework/i)).toBeNull()
    fireEvent.click(screen.getByText('Gentle'))
    fireEvent.click(saveBar())
    await waitFor(() => expect(auth.updateProfileFields).toHaveBeenCalled())
    expect(auth.updateProfileFields.mock.calls[0][0].teacherPreferences.ai).toMatchObject({
      homeworkDifficulty: 'hard', assessmentDifficulty: 'easy',
    })
  })

  it('Resources promises nothing about worksheets or homework', async () => {
    show(ResourcesPanel)
    expect(await screen.findByText(/Lesson plans and schemes of work start from this/)).toBeInTheDocument()
    expect(screen.queryByText(/worksheet|homework/i)).toBeNull()
  })
})

describe('Notifications', () => {
  it('lists only what teachers are sent, and keeps the hidden switches as saved', async () => {
    auth.userProfile = { notificationPrefs: { categories: { learning: false } } }
    show(NotificationsPanel)
    for (const title of ['Payments', 'Account', 'System', 'Announcements']) {
      expect(screen.getByText(title)).toBeInTheDocument()
    }
    for (const title of ['Learning', 'Lesson Plans', 'Assessments']) {
      expect(screen.queryByText(title)).toBeNull()
    }
    fireEvent.click(screen.getByRole('switch', { name: /Announcements/ }))
    fireEvent.click(saveBar())
    await waitFor(() => expect(auth.updateProfileFields).toHaveBeenCalled())
    expect(auth.updateProfileFields.mock.calls[0][0].notificationPrefs.categories).toMatchObject({
      learning: false, announcements: false,
    })
  })
})
