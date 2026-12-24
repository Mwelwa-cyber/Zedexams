import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useSchoolProfileForm } from './useSchoolProfileForm'

const account = vi.hoisted(() => ({ profile: undefined }))
vi.mock('../../../contexts/AuthContext', () => {
  const currentUser = { uid: 'u1' }
  return { useAuth: () => ({ currentUser, userProfile: account.profile }) }
})
const service = vi.hoisted(() => ({ getSchoolProfileStrict: vi.fn(), saveSchoolProfile: vi.fn() }))
vi.mock('../../../utils/schoolProfileService', () => service)

describe('useSchoolProfileForm', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    account.profile = undefined
  })

  it('starts from the school named at sign-up, and stores it with the next save', async () => {
    account.profile = { school: 'Kafue Primary School' }
    service.getSchoolProfileStrict.mockResolvedValue(null)
    service.saveSchoolProfile.mockResolvedValue({})
    const { result } = renderHook(() => useSchoolProfileForm())
    await waitFor(() => expect(result.current.form.schoolName).toBe('Kafue Primary School'))
    // Opening the page is not a change: leaving it must not ask to save.
    expect(result.current.dirty).toBe(false)

    act(() => result.current.patch({ motto: 'Light' }))
    expect(result.current.dirty).toBe(true)
    await act(async () => { await result.current.save() })
    expect(service.saveSchoolProfile).toHaveBeenCalledWith('u1', { schoolName: 'Kafue Primary School', motto: 'Light' })
    expect(result.current.dirty).toBe(false)
  })

  it('a saved name wins over the sign-up one', async () => {
    account.profile = { school: 'Kafue Primary School' }
    service.getSchoolProfileStrict.mockResolvedValue({ schoolName: 'Kabulonga' })
    const { result } = renderHook(() => useSchoolProfileForm())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.form.schoolName).toBe('Kabulonga')
  })

  it('a failed load shows no name as if it were saved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    account.profile = { school: 'Kafue Primary School' }
    service.getSchoolProfileStrict.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useSchoolProfileForm())
    await waitFor(() => expect(result.current.loadError).toBe(true))
    expect(result.current.form.schoolName).toBe('')
    expect(result.current.dirty).toBe(false)
  })

  it('keeps both uploads, and text typed meanwhile, when two finish out of step', async () => {
    service.getSchoolProfileStrict.mockResolvedValue({ schoolName: 'Kabulonga' })
    const finish = []
    service.saveSchoolProfile.mockImplementation(() => new Promise((resolve) => finish.push(resolve)))
    const { result } = renderHook(() => useSchoolProfileForm())
    await waitFor(() => expect(result.current.loading).toBe(false))

    // Both start from the same render, as two uploads in progress do.
    const { saveFields } = result.current
    let logo
    let letterhead
    act(() => {
      logo = saveFields({ schoolLogoUrl: 'https://x/logo.png' })
      letterhead = saveFields({ letterheadUrl: 'https://x/head.png' })
    })
    act(() => result.current.patch({ footerText: 'Science' }))
    await act(async () => { finish.forEach((f) => f()); await Promise.all([logo, letterhead]) })

    expect(result.current.form).toMatchObject({
      schoolName: 'Kabulonga',
      schoolLogoUrl: 'https://x/logo.png',
      letterheadUrl: 'https://x/head.png',
      footerText: 'Science',
    })
    // The footer is still unsaved, so Save stays on offer.
    expect(result.current.dirty).toBe(true)
  })
})
