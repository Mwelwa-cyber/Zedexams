import { describe, it, expect, vi, beforeEach } from 'vitest'

const app = vi.hoisted(() => ({ native: true, share: vi.fn() }))
vi.mock('../../utils/runtime.js', () => ({ isNativePlatform: () => app.native }))
vi.mock('@capacitor/share', () => ({ Share: { share: app.share } }))

import { shareLink } from './shareLink'

const link = { title: 'Maths 2025', text: 'Maths 2025', url: 'https://zedexams.com/papers/m25' }
const writeText = vi.fn(async () => {})

beforeEach(() => {
  vi.clearAllMocks()
  app.native = true
  app.share.mockResolvedValue({})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

describe('shareLink', () => {
  it('opens the phone’s share window in the app', async () => {
    expect(await shareLink(link)).toBe('shared')
    expect(app.share).toHaveBeenCalledWith(expect.objectContaining(link))
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies nothing when they shut the window', async () => {
    app.share.mockRejectedValue(new Error('Share canceled'))
    expect(await shareLink(link)).toBe('closed')
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the link when the app cannot share, or the browser has no share window', async () => {
    app.share.mockRejectedValue(new Error('not implemented'))
    expect(await shareLink(link)).toBe('copied')
    app.native = false
    expect(await shareLink(link)).toBe('copied')
    expect(writeText).toHaveBeenLastCalledWith('Maths 2025\n\nhttps://zedexams.com/papers/m25')
  })
})
