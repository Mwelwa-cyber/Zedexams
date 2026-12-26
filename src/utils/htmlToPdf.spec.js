import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ on: false }))
vi.mock('./runtime.js', () => ({
  isNativePlatform: () => native.on,
  isMobileBrowser: () => false,
  apiUrl: (path) => (native.on ? `https://zedexams.com${path}` : path),
}))
vi.mock('./saveBlob.js', () => ({ saveBlob: vi.fn() }))
// Rendering always fails here: these tests are about what happens next.
const probe = vi.hoisted(() => ({ rule: '' }))
vi.mock('html2canvas', () => ({ default: vi.fn(async () => {
  probe.rule = document.querySelector('style[data-pdf-baseline]')?.textContent || ''
  throw new Error('render failed')
}) }))
vi.mock('jspdf', () => ({ jsPDF: function JsPdf() { this.internal = { pageSize: { getWidth: () => 595.28, getHeight: () => 841.89 } } } }))

import { downloadHtmlAsPdf, fitContainedImages, rewriteImagesToProxy, waitForAssets } from './htmlToPdf.js'

const SRC = 'https://firebasestorage.googleapis.com/v0/b/x/o/a.png?alt=media'

function docWith(src) {
  const doc = document.implementation.createHTMLDocument('')
  const img = doc.createElement('img')
  img.setAttribute('src', src)
  doc.body.appendChild(img)
  return { doc, img }
}

beforeEach(() => { native.on = false; vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => vi.restoreAllMocks())

describe('images in a downloaded PDF', () => {
  it('uses the page origin on the web and the live site in the Android app', () => {
    const web = docWith(SRC)
    rewriteImagesToProxy(web.doc)
    expect(web.img.getAttribute('src')).toBe(`${window.location.origin}/api/image-proxy?url=${encodeURIComponent(SRC)}`)

    native.on = true
    const app = docWith(SRC)
    rewriteImagesToProxy(app.doc)
    expect(app.img.getAttribute('src')).toBe(`https://zedexams.com/api/image-proxy?url=${encodeURIComponent(SRC)}`)
  })

  it('puts the original address back when the proxy does not deliver', async () => {
    const { doc, img } = docWith(SRC)
    const originals = rewriteImagesToProxy(doc)
    const failed = await waitForAssets(doc, { originals, timeout: 20 })
    expect(img.getAttribute('src')).toBe(SRC)
    expect(failed).toBe(1)
  })
})

describe('a picture keeps its shape', () => {
  // html2canvas ignores object-fit, so a 400x300 heart in a 500x100 box was
  // printed five times as wide as it is high.
  it('gives a contained picture its own shape inside the same box', () => {
    const img = document.createElement('img')
    img.style.objectFit = 'contain'
    document.body.appendChild(img)
    const size = { naturalWidth: 400, naturalHeight: 300, clientWidth: 500, clientHeight: 100 }
    for (const [key, value] of Object.entries(size)) Object.defineProperty(img, key, { value })
    fitContainedImages(document)
    expect(parseFloat(img.style.width) / parseFloat(img.style.height)).toBeCloseTo(400 / 300)
    expect(parseFloat(img.style.width) + 2 * parseFloat(img.style.paddingLeft)).toBeCloseTo(500)
    img.remove()
  })
})

describe('where the words sit', () => {
  // Our base style makes every image display:block, which made html2canvas
  // print all text one line too low.
  it('keeps the measuring image inline while the picture is drawn, and only then', async () => {
    await expect(downloadHtmlAsPdf('<p>x</p>', 'x.pdf')).rejects.toThrow()
    expect(probe.rule).toContain('body > div > img')
    expect(probe.rule).toContain('display:inline !important')
    expect(document.querySelector('style[data-pdf-baseline]')).toBeNull()
  })
})

describe('when the PDF cannot be made', () => {
  it('throws when there is no print fallback', async () => {
    await expect(downloadHtmlAsPdf('<p>x</p>', 'x.pdf')).rejects.toThrow('Could not create the PDF')
  })

  it('returns false when the print fallback opened, and throws its message when it did not', async () => {
    const onFallback = vi.fn()
    expect(await downloadHtmlAsPdf('<p>x</p>', 'x.pdf', { onFallback })).toBe(false)
    expect(onFallback).toHaveBeenCalled()
    await expect(downloadHtmlAsPdf('<p>x</p>', 'x.pdf', {
      onFallback: () => { throw new Error('Your browser blocked the print window.') },
    })).rejects.toThrow('blocked the print window')
  })

  it('does not try to print in the Android app, which has no print window', async () => {
    native.on = true
    const onFallback = vi.fn()
    await expect(downloadHtmlAsPdf('<p>x</p>', 'x.pdf', { onFallback })).rejects.toThrow('Could not create the PDF')
    expect(onFallback).not.toHaveBeenCalled()
  })
})
