import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  app: true,
  saved: null,
  kept: null,
  attest: vi.fn(),
  resolve: vi.fn(),
  download: vi.fn(),
  drop: vi.fn(),
  keep: vi.fn(),
  replace: vi.fn(),
}))
vi.mock('../../../firebase/config', () => ({ ensureAuthAttestation: h.attest }))
vi.mock('../../../utils/pastPapers', () => ({ resolvePaperUrl: h.resolve }))
vi.mock('./paperOfflineStore', () => ({ getPaperFile: async () => h.saved, replacePaperFile: h.replace }))
vi.mock('../../../shared/utils/appFileStore', () => ({
  appKeepsFiles: () => h.app,
  downloadFile: h.download,
  dropKeptFile: h.drop,
  keepFile: h.keep,
  keptFile: async () => h.kept,
}))
import { deviceFile } from '../../../shared/utils/deviceFile'
import { fetchPaperFile, paperFileOnPhone } from './paperFiles'

const ADDRESS = 'https://firebasestorage.googleapis.com/paper?token=1'
const pdf = new Blob(['x'], { type: 'application/pdf' })

beforeEach(() => {
  h.app = true
  h.saved = null
  h.kept = null
  h.attest.mockReset().mockResolvedValue({ ok: true })
  h.resolve.mockReset().mockResolvedValue(ADDRESS)
  h.download.mockReset().mockResolvedValue(pdf)
  h.drop.mockReset()
  h.keep.mockReset()
  h.replace.mockReset()
  URL.createObjectURL = vi.fn(() => 'blob:paper')
})
afterEach(() => { delete URL.createObjectURL })

describe('a paper file in the Android app', () => {
  it('uses what the learner saved first', async () => {
    h.saved = new Blob(['saved'])
    const url = await paperFileOnPhone('p1', 'papers/a.pdf')
    expect(deviceFile(url).blob).toBe(h.saved)
    expect(h.download).not.toHaveBeenCalled()
  })

  it('opens the copy it kept, and forgets it when the paper was uploaded again', async () => {
    h.kept = { blob: pdf, from: ADDRESS }
    expect(await paperFileOnPhone('p1', 'papers/a.pdf')).toBe('blob:paper')
    await vi.waitFor(() => expect(h.resolve).toHaveBeenCalled())
    expect(h.drop).not.toHaveBeenCalled()

    h.resolve.mockResolvedValue('https://firebasestorage.googleapis.com/paper?token=2')
    await paperFileOnPhone('p1', 'papers/a.pdf')
    await vi.waitFor(() => expect(h.drop).toHaveBeenCalledWith('papers/a.pdf'))
  })

  it('waits for the device check, downloads a PDF once and keeps it', async () => {
    expect(await fetchPaperFile('papers/a.pdf')).toBe('blob:paper')
    expect(h.attest.mock.invocationCallOrder[0]).toBeLessThan(h.resolve.mock.invocationCallOrder[0])
    expect(h.keep).toHaveBeenCalledWith('papers/a.pdf', pdf, ADDRESS)
  })

  it('leaves a scanned page to the picture itself', async () => {
    expect(await fetchPaperFile('papers/page-1.jpg')).toBe(ADDRESS)
    expect(h.download).not.toHaveBeenCalled()
  })

  it('lets the reader try when the download fails', async () => {
    h.download.mockRejectedValue(new Error('file 500'))
    expect(await fetchPaperFile('papers/a.pdf')).toBe(ADDRESS)
    expect(h.keep).not.toHaveBeenCalled()
  })

  it('changes nothing on the website', async () => {
    h.app = false
    expect(await fetchPaperFile('papers/a.pdf')).toBe(ADDRESS)
    expect(h.attest).not.toHaveBeenCalled()
    expect(h.download).not.toHaveBeenCalled()
  })
})

describe('a saved copy that is no good', () => {
  beforeEach(() => { h.app = false })

  it('is mended when the reader asks for it again', async () => {
    h.saved = new Blob(['not a paper'])
    const { renew } = deviceFile(await paperFileOnPhone('p1', 'papers/a.pdf'))
    expect(await renew()).toBe(pdf)
    expect(h.download).toHaveBeenCalledWith(ADDRESS, { cache: 'reload' })
    expect(h.replace).toHaveBeenCalledWith('p1', 'papers/a.pdf', pdf)
  })

  it('is mended before it is shown when it is empty, a scanned page too', async () => {
    h.saved = new Blob([])
    expect(deviceFile(await paperFileOnPhone('p1', 'papers/page-1.jpg')).blob).toBe(pdf)
    expect(h.replace).toHaveBeenCalledWith('p1', 'papers/page-1.jpg', pdf)
  })

  it('counts as not saved when it is empty and cannot be had again', async () => {
    h.saved = new Blob([])
    h.download.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await paperFileOnPhone('p1', 'papers/a.pdf')).toBeNull()
  })
})
