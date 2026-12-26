/**
 * The one way to print a document we built as HTML.
 *
 * Website: the document gets a window of its own and the browser's print
 * dialog, so only the document reaches the printer.
 *
 * Android app: its page has no print and no second window. window.open('')
 * there either does nothing or writes over the app itself, so the same
 * document is saved as a PDF in the phone's Downloads instead, and the button
 * says "Save PDF" (printLabel).
 *
 * scripts/test-pdf-export-window.test.js keeps every other file from opening a
 * print window by itself.
 */
import { isNativePlatform } from './runtime.js'

export const PRINT_WINDOW_BLOCKED =
  'Your browser blocked the print window. Please allow pop-ups and try again.'

/** True in the Android app, where Print can only save a file. */
export const printSavesPdf = () => isNativePlatform()

/** What a print button says: the website's own words, or "Save PDF" in the app. */
export const printLabel = (label = 'Print') => (printSavesPdf() ? 'Save PDF' : label)

/** The app itself names the file it saved; these end a "Making the PDF" message. */
export const PDF_SAVED = 'The PDF is ready.'
export const picturesMissing = (n) =>
  `The PDF is ready, but ${n === 1 ? '1 picture is' : `${n} pictures are`} missing from it. Check your internet and try again.`

/**
 * Open the empty window a document will be written into. Call it straight from
 * the press: after an `await` the browser blocks it. Returns null when it was
 * blocked, and always in the app. `size` is {width, height}, or null for a
 * browser tab.
 *
 * Never pass `noopener`/`noreferrer`: the window then opens but the call
 * returns null, and the teacher gets a blank page.
 */
export function openPrintWindow(size) {
  if (typeof window === 'undefined' || isNativePlatform()) return null
  if (size === null) return window.open('', '_blank')
  const { width = 900, height = 1100 } = size || {}
  return window.open('', '_blank', `width=${width},height=${height}`)
}

/**
 * Print `html`, or save it as a PDF in the app.
 *
 *   filename  the PDF's name in the app
 *   win       a window already opened by the press (openPrintWindow)
 *   size      of the window opened here (see openPrintWindow)
 *   delay     ms between the page being ready and the print dialog
 *   before    async (win) => …, waited for before the dialog opens
 *   pdf       options for the app's PDF: {orientation, pageRule, onImageFailures}
 *
 * On the website it returns the window at once, and throws when it was blocked.
 * In the app it returns a promise that ends when the file is saved, so callers
 * `await` it either way.
 */
export function printHtml(html, { filename = 'document.pdf', win: given = null, size, delay = 120, before, pdf } = {}) {
  if (printSavesPdf()) return savePdf(html, filename, pdf)
  const win = given || openPrintWindow(size)
  if (!win) throw new Error(PRINT_WINDOW_BLOCKED)
  win.document.open()
  win.document.write(html)
  win.document.close()
  const ready = async () => {
    if (before) await before(win)
    // The teacher may have closed it, or may print by hand with Ctrl+P.
    try { if (!win.closed) { win.focus(); win.print() } } catch { /* window closed */ }
  }
  const state = win.document.readyState
  if (!state || state === 'complete') setTimeout(ready, delay)
  else win.addEventListener('load', () => setTimeout(ready, delay), { once: true })
  return win
}

async function savePdf(html, filename, options) {
  // Loaded on the press: the page that has a print button does not need the
  // PDF code to open.
  const { downloadHtmlAsPdf } = await import('./htmlToPdf.js')
  return downloadHtmlAsPdf(html, filename, options)
}
