/**
 * Behaviour tests for PdfPageStream.jsx — the continuous-scroll PDF viewer.
 *
 * What matters here is the shape of the surface, because that is what made
 * PDF papers read differently from scanned (image) papers in the first
 * place:
 *   - every page of the document is laid out at once, so the reader scrolls
 *     rather than tapping Next,
 *   - the stack flows in the document — no nested vertical scroller
 *     competing with the page for the swipe (the bug PdfJsViewer.spec.jsx
 *     locks in for the old viewer),
 *   - a swipe that starts on the paper still scrolls (`pan-y`) and pinch
 *     zoom survives,
 *   - only a bounded window of pages ever holds a canvas — the whole reason
 *     this is virtualised instead of reusing PdfScrollViewer,
 *   - the glass dock is suppressible for surfaces that own the bottom edge.
 *
 * jsdom reports clientWidth 0 and has no canvas 2D context, so no page is
 * ever rasterised here: every page stays in its skeleton state. That is the
 * point — the layout contract is what is under test, not PDF.js.
 */
import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
  if (!globalThis.IntersectionObserver) {
    globalThis.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
  globalThis.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
  )
})

const PAGE_COUNT = 11

function fakePage() {
  return {
    getViewport: ({ scale = 1 }) => ({ width: 595 * scale, height: 842 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
  }
}

// A file whose bytes start with "x" is not a PDF.
vi.mock('../../utils/pdfjsLoader', () => ({
  loadPdfjs: () =>
    Promise.resolve({
      getDocument: ({ data }) => ({
        promise: new Uint8Array(data)[0] === 120
          ? Promise.reject(new Error('Invalid PDF structure.'))
          : Promise.resolve({
            numPages: PAGE_COUNT,
            getPage: () => Promise.resolve(fakePage()),
            destroy() {},
          }),
      }),
    }),
}))

import { MemoryRouter } from 'react-router-dom'
import PdfPageStream from './PdfPageStream'
import { deviceFileUrl } from '../utils/deviceFile'

/** The page stack is the element the page <article>s live in. */
function stackEl() {
  return document.querySelector('[data-page-number="1"]').parentElement
}

describe('PdfPageStream', () => {
  it('lays out every page of the document as one scrollable stack', async () => {
    render(<PdfPageStream url="https://example.test/paper.pdf" title="Grade 7 CTS 2025" />)

    await waitFor(() => {
      expect(document.querySelectorAll('article[data-page-number]')).toHaveLength(PAGE_COUNT)
    })
    // Per-page captions match the image-paper stack's wording exactly.
    // (Scoped to the articles: the sticky chip and the dock carry the same
    // "Page N of M" string, so an unscoped query matches three elements.)
    const captions = Array.from(
      document.querySelectorAll('article[data-page-number] > p'),
    ).map((p) => p.textContent)
    expect(captions[0]).toBe(`Page 1 of ${PAGE_COUNT}`)
    expect(captions[PAGE_COUNT - 1]).toBe(`Page ${PAGE_COUNT} of ${PAGE_COUNT}`)
  })

  it('flows in the document — no nested vertical scroller, and touch pan survives', async () => {
    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    await waitFor(() => expect(document.querySelector('[data-page-number="1"]')).toBeTruthy())

    const stack = stackEl()
    // A nested overflow-y box would steal the swipe from the document, which
    // is exactly the failure the old viewer had to be patched for.
    expect(stack.className).not.toMatch(/overflow-y-auto|overflow-auto/)
    expect(stack.style.overflowY).toBe('')
    // pan-y is essential: without it a single-finger swipe on the paper stops
    // scrolling the page.
    expect(stack.style.touchAction).toContain('pan-y')
    // …and `pinch-zoom` must NOT be listed. It was, until the component took
    // the gesture over itself: the Capacitor Android WebView has the browser's
    // pinch switched off (`setBuiltInZoomControls` defaults to false), so the
    // keyword did nothing at all for the learners who most needed to enlarge a
    // paper — while on a browser that does honour it, the browser and
    // usePinchZoom would both claim the same two fingers.
    expect(stack.style.touchAction).not.toContain('pinch-zoom')
  })

  it('keeps a zoomed page panning inside its own row', async () => {
    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    await waitFor(() => expect(document.querySelector('[data-page-number="1"]')).toBeTruthy())

    // Horizontal overflow lives on the per-page strip, not the stack: a
    // horizontally scrollable stack would compute overflow-y to `auto` and
    // reintroduce the nested vertical scrollbar.
    const strip = document.querySelector('[data-page-number="1"] .overflow-x-auto')
    expect(strip).toBeTruthy()
    expect(strip.style.touchAction).toContain('pan-y')
    // pan-x is what lets a zoomed page be dragged sideways with one finger.
    expect(strip.style.touchAction).toContain('pan-x')
    expect(stackEl().className).not.toMatch(/overflow-x-auto/)
  })

  it('zooms the whole stack, and offers a visible control as well as the gesture', async () => {
    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    await waitFor(() => expect(document.querySelector('[data-page-number="1"]')).toBeTruthy())

    // The pill is the answer to "I could not find any way to make it bigger":
    // pinch is the gesture people reach for, but it is invisible.
    const zoomIn = screen.getByLabelText('Zoom in')
    expect(zoomIn).toBeInTheDocument()
    expect(screen.getByLabelText('Zoom out')).toBeInTheDocument()
    // At fit-to-width there is nothing to reset to, so no Fit button.
    expect(screen.queryByLabelText('Fit the page to the screen')).toBeNull()
    expect(screen.getByText('100%')).toBeInTheDocument()

    fireEvent.click(zoomIn)
    await waitFor(() => expect(screen.getByText('125%')).toBeInTheDocument())
    // Once off fit-to-width there is always a way back — a learner who zoomed
    // by accident must never be stranded.
    expect(screen.getByLabelText('Fit the page to the screen')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Fit the page to the screen'))
    await waitFor(() => expect(screen.getByText('100%')).toBeInTheDocument())
  })

  it('anchors every page box on the zoom, so zooming enlarges the paper rather than one page', async () => {
    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    await waitFor(() => expect(document.querySelector('[data-page-number="1"]')).toBeTruthy())

    // Every page carries the anchor hook the gesture measures against; a zoom
    // that only moved the page under the fingers would leave the rest of the
    // paper at the old size.
    expect(document.querySelectorAll('article[data-page-number] [data-zoom-anchor]'))
      .toHaveLength(PAGE_COUNT)
  })

  it('rasterises only a bounded window of pages', async () => {
    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    await waitFor(() => expect(document.querySelector('[data-page-number="1"]')).toBeTruthy())

    // Every page has a canvas element (so the ref exists when its turn comes)
    // but an un-drawn page keeps it hidden behind a skeleton — proof the
    // stack is virtualised rather than rendering all 11 pages up front.
    const canvases = document.querySelectorAll('article[data-page-number] canvas')
    expect(canvases).toHaveLength(PAGE_COUNT)
    const visible = Array.from(canvases).filter((c) => !c.className.includes('hidden'))
    expect(visible.length).toBeLessThanOrEqual(3)
  })

  it('shows the sticky page indicator only when the dock is not carrying it', async () => {
    const { unmount } = render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    await waitFor(() => expect(document.querySelector('[data-page-number="1"]')).toBeTruthy())
    // Dock present: it already shows "N / M", so no second floating chip.
    expect(document.querySelector('.sticky')).toBeNull()
    unmount()

    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" showDock={false} />)
    await waitFor(() => expect(document.querySelector('[data-page-number="1"]')).toBeTruthy())
    expect(document.querySelector('.sticky')).toBeTruthy()
  })

  it('keeps the glass dock by default and suppresses it when asked', async () => {
    // The dock is the only way to jump pages in a PDF, so it survives the
    // move to continuous scroll — its arrows now scroll instead of paging.
    const { unmount } = render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    await waitFor(() => expect(screen.getByLabelText('Next page')).toBeInTheDocument())
    unmount()

    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" showDock={false} />)
    await waitFor(() => {
      expect(document.querySelectorAll('article[data-page-number]').length).toBe(PAGE_COUNT)
    })
    // Timed practice owns the bottom edge (timer + submit) — no dock there.
    expect(screen.queryByLabelText('Next page')).toBeNull()
  })
})

describe('PdfPageStream — a copy saved on the device', () => {
  const file = (text) => ({ arrayBuffer: async () => new TextEncoder().encode(text).buffer })
  const pageOne = () => document.querySelector('[data-page-number="1"]')
  let online
  let liveFetch
  let made = 0

  beforeEach(() => {
    online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    URL.createObjectURL = () => `blob:https://zedexams.com/${made += 1}`
    liveFetch = globalThis.fetch
    // What the live site's Content-Security-Policy does to a page that fetches a blob: address.
    globalThis.fetch = vi.fn(async (url) => {
      if (url.startsWith('blob:')) throw new TypeError('Failed to fetch')
      return liveFetch(url)
    })
  })
  afterEach(() => {
    online.mockRestore()
    globalThis.fetch = liveFetch
    delete URL.createObjectURL
  })

  it('opens without fetching its address, which the live site refuses', async () => {
    const renew = vi.fn()
    render(<PdfPageStream url={deviceFileUrl(file('%PDF'), renew)} title="Paper" />)
    await waitFor(() => expect(pageOne()).not.toBeNull())
    expect(globalThis.fetch).not.toHaveBeenCalled()
    expect(renew).not.toHaveBeenCalled()
  })

  it('gets a new copy by itself when the saved one will not open', async () => {
    const renew = vi.fn(async () => file('%PDF'))
    render(<PdfPageStream url={deviceFileUrl(file('x'), renew)} title="Paper" />)
    await waitFor(() => expect(pageOne()).not.toBeNull())
    expect(renew).toHaveBeenCalledTimes(1)
  })

  it('with no internet, says it is the saved copy that failed', async () => {
    online.mockReturnValue(false)
    const renew = vi.fn()
    render(<PdfPageStream url={deviceFileUrl(file('x'), renew)} title="Paper" />)
    expect(await screen.findByText(/The saved copy did not open/)).toBeInTheDocument()
    expect(renew).not.toHaveBeenCalled()
    expect(screen.queryByText('Loading…')).toBeNull()
  })

  it('does not tell a learner who is online that there is no internet', async () => {
    globalThis.fetch = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    render(<PdfPageStream url="https://example.test/paper.pdf" title="Paper" />)
    expect(await screen.findByText(/The paper did not download/)).toBeInTheDocument()
    expect(screen.queryByText(/couldn't connect to the internet/)).toBeNull()
  })
})

describe('PdfPageStream — a paper stays inside ZedExams', () => {
  const show = (props) => render(<MemoryRouter><PdfPageStream url="https://example.test/paper.pdf" title="Paper" {...props} /></MemoryRouter>)
  const openMenu = async () => {
    await waitFor(() => expect(screen.getByRole('button', { name: 'More viewer options' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'More viewer options' }))
  }

  it('has no Print, and no save menu on the pages', async () => {
    const { container } = show()
    await openMenu()
    expect(screen.getByRole('menuitem', { name: /Rotate/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Print/ })).toBeNull()
    // false: the browser's own menu was stopped.
    expect(fireEvent.contextMenu(container.querySelector('canvas'))).toBe(false)
  })

  it('never links to the file when a paper fails, and offers a report the second time', async () => {
    const missing = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404 })
    const { container } = show({ reportTo: '/settings/help?report=1' })
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', '/settings/help?report=1')
    expect(container.querySelector('a[target="_blank"], a[href*="paper.pdf"]')).toBeNull()
    missing.mockRestore()
  })
})
