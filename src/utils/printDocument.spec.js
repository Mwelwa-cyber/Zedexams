import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ on: false }))
vi.mock('./runtime.js', () => ({ isNativePlatform: () => native.on }))
const save = vi.hoisted(() => vi.fn(async () => true))
vi.mock('./htmlToPdf.js', () => ({ downloadHtmlAsPdf: save }))

import { openPrintWindow, printHtml, printLabel } from './printDocument.js'

function fakeWindow(readyState = 'complete') {
  const win = {
    document: { readyState, open: vi.fn(), write: vi.fn(), close: vi.fn() },
    addEventListener: vi.fn((_, fn) => { win.loaded = fn }),
    focus: vi.fn(),
    print: vi.fn(),
  }
  return win
}

beforeEach(() => { native.on = false; save.mockClear(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('on the website', () => {
  it('opens the window during the press, writes the document and prints it once', async () => {
    const win = fakeWindow()
    const open = vi.spyOn(window, 'open').mockReturnValue(win)
    expect(printHtml('<p>Paper</p>', { delay: 200 })).toBe(win)
    expect(open).toHaveBeenCalledWith('', '_blank', 'width=900,height=1100')
    expect(win.document.write).toHaveBeenCalledWith('<p>Paper</p>')
    await vi.advanceTimersByTimeAsync(199)
    expect(win.print).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(win.print).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
  })

  it('waits for the page to load, and for whatever the caller waits for', async () => {
    const win = fakeWindow('loading')
    let pictures
    printHtml('x', { win, before: () => new Promise((ok) => { pictures = ok }) })
    await vi.advanceTimersByTimeAsync(5000)
    expect(win.print).not.toHaveBeenCalled()
    win.loaded()
    await vi.advanceTimersByTimeAsync(5000)
    expect(win.print).not.toHaveBeenCalled()
    pictures()
    await vi.advanceTimersByTimeAsync(0)
    expect(win.print).toHaveBeenCalledTimes(1)
  })

  it('says so at once when the browser blocked the window', () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    expect(() => printHtml('x')).toThrow(/blocked the print window/)
  })

  it('keeps the button words', () => expect(printLabel('Print report')).toBe('Print report'))
})

describe('in the Android app', () => {
  beforeEach(() => { native.on = true })

  it('saves a PDF under its name and opens no window', async () => {
    const open = vi.spyOn(window, 'open')
    await printHtml('<p>Paper</p>', { filename: 'Paper.pdf', pdf: { pageRule: true } })
    expect(save).toHaveBeenCalledWith('<p>Paper</p>', 'Paper.pdf', { pageRule: true })
    expect(openPrintWindow()).toBeNull()
    expect(open).not.toHaveBeenCalled()
  })

  it('passes on a PDF that could not be made', async () => {
    save.mockRejectedValueOnce(new Error('Could not create the PDF. Please try again.'))
    await expect(printHtml('x')).rejects.toThrow('Could not create the PDF')
  })

  it('says Save PDF on the button', () => expect(printLabel('Print report')).toBe('Save PDF'))
})
