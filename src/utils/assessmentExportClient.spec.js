import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const native = vi.hoisted(() => ({ on: false }))
const saveBlob = vi.hoisted(() => vi.fn(async () => {}))
const request = vi.hoisted(() => vi.fn())

vi.mock('../firebase/config.js', () => ({ default: {} }))
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => (...args) => request(...args),
}))
// The real runtime.js, so the address it builds is the one the app would use.
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.on } }))
vi.mock('./saveBlob.js', () => ({ saveBlob }))

import { startBrandedDownload, AssessmentExportError } from './assessmentExportClient.js'

const args = { assessmentId: 'a1', exportType: 'paper-docx' }
let click

beforeEach(() => {
  native.on = false
  saveBlob.mockClear()
  request.mockReset().mockResolvedValue({
    data: { status: 'ready', cacheHit: true, downloadPath: '/downloads/assessments/a1/paper-docx', ticket: 't 1' },
  })
  click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('startBrandedDownload', () => {
  it('follows the link in a browser', async () => {
    await startBrandedDownload(args)
    expect(click).toHaveBeenCalledTimes(1)
    expect(saveBlob).not.toHaveBeenCalled()
  })

  it('fetches from the site and saves the file in the Android app', async () => {
    native.on = true
    const fetchMock = vi.fn(async () => new Response('file', {
      headers: { 'Content-Disposition': "attachment; filename=\"GRADE_4_TEST.docx\"; filename*=UTF-8''GRADE_4_TEST.docx" },
    }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(startBrandedDownload(args)).resolves.toEqual({ status: 'ready', cacheHit: true })
    expect(fetchMock).toHaveBeenCalledWith('https://zedexams.com/downloads/assessments/a1/paper-docx?t=t%201')
    expect(saveBlob).toHaveBeenCalledWith(expect.anything(), 'GRADE_4_TEST.docx')
    // Following the link there only reloads the app.
    expect(click).not.toHaveBeenCalled()
  })

  it.each([
    ['refused', async () => { throw new TypeError('Failed to fetch') }],
    ['an error page', async () => new Response('no', { status: 404 })],
    ['a web page', async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })],
  ])('hands over to the in-app exporter when the fetch is %s', async (_name, impl) => {
    native.on = true
    vi.stubGlobal('fetch', vi.fn(impl))
    await expect(startBrandedDownload(args)).rejects.toBeInstanceOf(AssessmentExportError)
    expect(saveBlob).not.toHaveBeenCalled()
  })
})
