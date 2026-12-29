import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  resolvePaperUrl: vi.fn(), loadPublicQuiz: vi.fn(), putPaperFile: vi.fn(), removePaperOffline: vi.fn(),
}))
vi.mock('../../../utils/pastPapers', () => ({ resolvePaperUrl: m.resolvePaperUrl }))
vi.mock('../../../utils/pastPaperQuiz', () => ({ loadPublicQuiz: m.loadPublicQuiz }))
vi.mock('../lib/paperOfflineStore', () => ({ putPaperFile: m.putPaperFile, removePaperOffline: m.removePaperOffline }))

import { savePaper } from './savePaper'

const paper = { id: 'm25', quizId: 'q1', quizStatus: 'attached' }
const save = (over = {}) => savePaper({ paper, title: 'Maths 2025', paths: ['a.pdf', 'b.pdf'], signal: new AbortController().signal, ...over })
const file = { ok: true, blob: async () => 'BYTES' }

beforeEach(() => {
  vi.clearAllMocks()
  m.resolvePaperUrl.mockImplementation(async (p) => `https://files.test/${p}`)
  m.loadPublicQuiz.mockResolvedValue({})
  m.putPaperFile.mockResolvedValue()
  vi.stubGlobal('fetch', vi.fn(async () => file))
})

describe('savePaper', () => {
  it('keeps every file with the paper’s name, and reads its quiz so that opens too', async () => {
    await save()
    expect(m.putPaperFile.mock.calls).toEqual([
      ['m25', 'a.pdf', 'BYTES', { title: 'Maths 2025' }],
      ['m25', 'b.pdf', 'BYTES', { title: 'Maths 2025' }],
    ])
    expect(m.loadPublicQuiz).toHaveBeenCalledWith('q1')
    expect(m.removePaperOffline).not.toHaveBeenCalled()
  })

  it('uses the copy the page already downloaded, and downloads again only if that cannot be read', async () => {
    fetch.mockRejectedValueOnce(new TypeError('no CORS'))
    await save({ paths: ['a.pdf'] })
    expect(fetch.mock.calls.map(([, o]) => o.cache)).toEqual(['force-cache', 'reload'])
  })

  it('does not call a paper saved when the file came back empty', async () => {
    fetch.mockResolvedValue({ ok: true, blob: async () => new Blob([]) })
    await expect(save({ paths: ['a.pdf'] })).rejects.toThrow('empty')
    expect(m.putPaperFile).not.toHaveBeenCalled()
    expect(m.removePaperOffline).toHaveBeenCalledWith('m25')
  })

  it('stops at once when the internet goes, and leaves nothing half saved', async () => {
    const stopper = new AbortController()
    m.resolvePaperUrl.mockReturnValueOnce(new Promise(() => {}))
    const saving = save({ signal: stopper.signal })
    stopper.abort()
    await expect(saving).rejects.toMatchObject({ name: 'AbortError' })
    expect(m.removePaperOffline).toHaveBeenCalledWith('m25')
  })
})
