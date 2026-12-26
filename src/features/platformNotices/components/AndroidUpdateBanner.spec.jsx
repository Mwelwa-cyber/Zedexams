import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'

const { phone, state } = vi.hoisted(() => ({ phone: { native: true, build: '100' }, state: {} }))
vi.mock('../../../utils/runtime', () => ({ isNativePlatform: () => phone.native }))
vi.mock('../../../utils/runtime.js', () => ({ isNativePlatform: () => phone.native }))
vi.mock('@capacitor/app', () => ({ App: { getInfo: async () => ({ version: '1.6.0', build: phone.build }), minimizeApp: vi.fn(async () => {}) } }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => state.auth }))
vi.mock('../../../contexts/PlatformSettingsContext', () => ({ usePlatformSettings: () => state.platform }))

import AndroidUpdateBanner from './AndroidUpdateBanner'
import { interruptionBudget } from '../../../services/entitlements/interruptionBudget'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'
import { App } from '@capacitor/app'

const PLAY = 'https://play.google.com/store/apps/details?id=com.zedexams.android'
let go
const Go = () => { go = useNavigate(); return null }
const show = async (settings, more = {}) => {
  state.platform = { settings, loaded: true, live: true, ...more.platform }
  state.auth = { authReady: true, isAdmin: false, ...more.auth }
  const view = render(<MemoryRouter><AndroidUpdateBanner /><Go /></MemoryRouter>)
  await act(async () => { await new Promise((r) => setTimeout(r, 400)) })
  return view
}
const page = () => screen.queryByRole('dialog', { name: 'Please update ZedExams' })
const thePage = () => screen.findByRole('dialog', { name: 'Please update ZedExams' }, { timeout: 5000 })
const strip = () => screen.queryByText('Update available.')
let online
beforeEach(() => { localStorage.clear(); phone.native = true; phone.build = '100'; online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true) })
afterEach(() => vi.restoreAllMocks())

describe('the strip', () => {
  it('leads to our Google Play page when no link is saved, and to no other site', async () => {
    const { unmount } = await show({ androidLatestBuild: 200 })
    expect(screen.getByRole('link', { name: 'Get the update' })).toHaveAttribute('href', PLAY)
    unmount()
    await show({ androidLatestBuild: 200, androidApkUrl: 'https://files.example/app.apk' })
    expect(screen.getByRole('link', { name: 'Get the update' })).toHaveAttribute('href', PLAY)
  })

  it('goes away for a week with Not now, not for good', async () => {
    const { unmount } = await show({ androidLatestBuild: 200 })
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(strip()).toBeNull()
    unmount()
    await show({ androidLatestBuild: 200 }).then((v) => { expect(strip()).toBeNull(); v.unmount() })
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 8 * 24 * 60 * 60 * 1000)
    await show({ androidLatestBuild: 200 })
    expect(strip()).toBeInTheDocument()
  })

  it('says nothing in the newest app or on the website', async () => {
    phone.build = '200'
    const { unmount } = await show({ androidLatestBuild: 200 })
    expect(strip()).toBeNull()
    unmount()
    phone.native = false
    await show({ androidLatestBuild: 300, androidMinBuild: 250 })
    expect(strip()).toBeNull()
    expect(page()).toBeNull()
  })
})

describe('the page that must be answered', () => {
  const old = { androidLatestBuild: 200, androidMinBuild: 150 }

  it('stands over an app that is too old, with one button, and Back leaves the app', async () => {
    await show(old)
    // Outside the page's own strips, or a header and any open window would cover it.
    expect((await thePage()).parentElement).toBe(document.body)
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Update on Google Play' })).toHaveAttribute('href', PLAY)
    expect(screen.queryByRole('button')).toBeNull()
    expect(handleBackPress()).toBe(true)
    await act(async () => {})
    await vi.waitFor(() => expect(App.minimizeApp).toHaveBeenCalled())
  })

  it.each([
    ['the settings are not read yet', { platform: { loaded: false } }],
    ['the settings could not be read', { platform: { live: false } }],
    ['it is an admin', { auth: { isAdmin: true } }],
    ['nobody knows yet who it is', { auth: { authReady: false } }],
  ])('never when %s', async (_why, more) => {
    await show(old, more)
    expect(page()).toBeNull()
    expect(strip()).toBeInTheDocument()
  })

  it('never without internet, where the update cannot be had', async () => {
    online.mockReturnValue(false)
    await show(old)
    expect(page()).toBeNull()
  })

  it('waits for a quiz or an exam to end', async () => {
    const pop = interruptionBudget.pushContext('quiz_active')
    await show(old)
    expect(page()).toBeNull()
    pop()
    await act(async () => { go('/results/1'); await new Promise((r) => setTimeout(r, 400)) })
    await thePage()
  })
})
