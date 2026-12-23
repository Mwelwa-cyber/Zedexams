import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

// A pdf.js stand-in that refuses two renders on one canvas, as the real one does.
const h = vi.hoisted(() => ({ tasks: [], overlaps: 0, busy: new Set() }))
vi.mock('../../utils/pdfjsLoader', () => ({
  loadPdfjs: async () => ({
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getViewport: ({ scale }) => ({ width: 100 * scale, height: 100 * scale }),
          render: ({ canvasContext, viewport }) => {
            const { canvas } = canvasContext
            if (h.busy.has(canvas)) h.overlaps += 1
            h.busy.add(canvas)
            const task = { width: viewport.width }
            task.promise = new Promise((resolve, reject) => {
              task.finish = () => { h.busy.delete(canvas); resolve() }
              task.cancel = vi.fn(() => {
                h.busy.delete(canvas)
                reject(Object.assign(new Error('cancelled'), { name: 'RenderingCancelledException' }))
              })
            })
            h.tasks.push(task)
            return task
          },
        }),
        destroy: vi.fn(),
      }),
    }),
  }),
}))

import PdfScrollViewer from './PdfScrollViewer'

let width
let onResize
const settle = () => new Promise(resolve => setTimeout(resolve, 200))

beforeEach(() => {
  h.tasks.length = 0
  h.overlaps = 0
  h.busy.clear()
  width = 300
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })))
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) { onResize = callback }
    observe() { onResize() }
    disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  HTMLCanvasElement.prototype.getContext = function getContext() { return { canvas: this } }
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('PdfScrollViewer', () => {
  it('does not start a second pass while the first is still drawing at the same width', async () => {
    render(<PdfScrollViewer url="/t.pdf" title="Timetable" />)
    await waitFor(() => expect(h.tasks).toHaveLength(1))
    await settle()
    expect(h.tasks).toHaveLength(1)
  })

  it('on a real resize, stops the running pass before drawing again', async () => {
    render(<PdfScrollViewer url="/t.pdf" title="Timetable" />)
    await waitFor(() => expect(h.tasks).toHaveLength(1))
    width = 500
    onResize()
    await waitFor(() => expect(h.tasks).toHaveLength(2))
    expect(h.tasks[0].cancel).toHaveBeenCalled()
    expect(h.tasks[1].width).toBe(500)
    expect(h.overlaps).toBe(0)
  })
})
