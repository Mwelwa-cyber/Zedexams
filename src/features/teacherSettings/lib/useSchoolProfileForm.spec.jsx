import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useSchoolProfileForm } from './useSchoolProfileForm'

vi.mock('../../../contexts/AuthContext', () => {
  const currentUser = { uid: 'u1' }
  return { useAuth: () => ({ currentUser }) }
})
const service = vi.hoisted(() => ({ getSchoolProfileStrict: vi.fn(), saveSchoolProfile: vi.fn() }))
vi.mock('../../../utils/schoolProfileService', () => service)

describe('useSchoolProfileForm', () => {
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
