import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const store = vi.hoisted(() => ({ app: true, keptFile: vi.fn(), keepShownPicture: vi.fn() }))
vi.mock('../utils/appFileStore', () => ({
  appKeepsFiles: () => store.app,
  isStorageFile: (url) => String(url).startsWith('https://firebasestorage.googleapis.com/'),
  keptFile: store.keptFile,
  keepShownPicture: store.keepShownPicture,
}))
import KeptImage from './KeptImage'

const URL_1 = 'https://firebasestorage.googleapis.com/v0/b/b/o/1.jpg?token=1'
const picture = () => screen.getByRole('img')

beforeEach(() => {
  store.app = true
  store.keptFile.mockReset().mockResolvedValue(null)
  store.keepShownPicture.mockReset().mockResolvedValue(true)
  URL.createObjectURL = vi.fn(() => 'blob:kept')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => { delete URL.createObjectURL; delete URL.revokeObjectURL })

describe('KeptImage', () => {
  it('is a plain picture on the website', () => {
    store.app = false
    render(<KeptImage src={URL_1} alt="Map" />)
    expect(picture()).toHaveAttribute('src', URL_1)
    expect(picture()).not.toHaveAttribute('crossorigin')
    expect(store.keptFile).not.toHaveBeenCalled()
  })

  it('leaves the app’s own pictures alone', () => {
    render(<KeptImage src="/images/zed.webp" alt="Zed" />)
    expect(picture()).toHaveAttribute('src', '/images/zed.webp')
    expect(store.keptFile).not.toHaveBeenCalled()
  })

  it('shows the kept copy and never asks the network', async () => {
    store.keptFile.mockResolvedValue({ blob: new Blob(['x']), from: URL_1 })
    const { unmount } = render(<KeptImage src={URL_1} alt="Map" />)
    await waitFor(() => expect(picture()).toHaveAttribute('src', 'blob:kept'))
    fireEvent.load(picture())
    expect(store.keepShownPicture).not.toHaveBeenCalled()
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:kept')
  })

  it('keeps a picture once it has been drawn', async () => {
    const onLoad = vi.fn()
    render(<KeptImage src={URL_1} keepAs="papers/1.jpg" alt="Map" onLoad={onLoad} />)
    await waitFor(() => expect(picture()).toHaveAttribute('src', URL_1))
    expect(picture()).toHaveAttribute('crossorigin', 'anonymous')
    fireEvent.load(picture())
    expect(store.keptFile).toHaveBeenCalledWith('papers/1.jpg')
    expect(store.keepShownPicture).toHaveBeenCalledWith(URL_1, 'papers/1.jpg')
    expect(onLoad).toHaveBeenCalledTimes(1)
  })

  it('asks once more the ordinary way before saying a picture is missing', async () => {
    const onError = vi.fn()
    render(<KeptImage src={URL_1} alt="Map" onError={onError} />)
    await waitFor(() => expect(picture()).toHaveAttribute('src', URL_1))
    fireEvent.error(picture())
    expect(onError).not.toHaveBeenCalled()
    expect(picture()).not.toHaveAttribute('crossorigin')
    fireEvent.error(picture())
    expect(onError).toHaveBeenCalledTimes(1)
  })
})
