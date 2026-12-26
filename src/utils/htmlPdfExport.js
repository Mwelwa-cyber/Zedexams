/**
 * Shared plumbing for the studio HTML→PDF exporters (flashcards, rubric,
 * notes, homework, full lesson, scheme of work, SBA task …).
 *
 * Each exporter keeps its own pure `build*PrintableHtml(data, opts)` template;
 * this module only factors the identical download/print shell around it:
 *
 *   - real-PDF download via htmlToPdf.js (lazy html2canvas + jsPDF), with
 *   - a window.print() fallback when client-side rendering fails, and
 *   - the free-plan diagonal watermark (exportWatermark.js).
 *
 * Printing goes through printDocument.js, which saves a PDF in the Android app.
 */
import { downloadHtmlAsPdf } from './htmlToPdf.js'
import { printHtml } from './printDocument.js'
import { injectHtmlWatermark, WATERMARK_TEXT } from './exportWatermark.js'

/** Escape a value for interpolation into HTML text/attribute context. */
export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Free-plan exports get the diagonal ZedExams watermark; paid/admin stay clean. */
export const withWatermark = (html, attribution) =>
  attribution ? injectHtmlWatermark(html, WATERMARK_TEXT) : html

/**
 * Wrap a pure HTML builder into `{ download, print }`.
 *
 *   download(data, filename, opts) → Promise<boolean> — saves a real .pdf,
 *     falling back to print() if rendering fails.
 *   print(data, opts) — the browser's print dialog; in the Android app it
 *     saves a PDF named `opts.filename`. Callers await it.
 *
 * `orientation` ('portrait' | 'landscape') sets the A4 canvas the real PDF is
 * rendered and paginated on; the print fallback reads `@page` from the HTML.
 *
 * `opts` is passed straight through to `buildHtml(data, opts)`; the one key
 * this shell reads itself is `opts.attribution` (watermark on/off).
 */
export function makePdfExporter(buildHtml, { emptyMessage = 'Nothing to export.', orientation = 'portrait' } = {}) {
  const render = (data, opts) => withWatermark(buildHtml(data, opts), opts.attribution)

  function print(data, opts = {}) {
    if (!data) throw new Error(emptyMessage)
    return printHtml(render(data, opts), {
      filename: opts.filename, size: { height: 1200 }, pdf: { orientation },
    })
  }

  async function download(data, filename, opts = {}) {
    if (!data) throw new Error(emptyMessage)
    return downloadHtmlAsPdf(render(data, opts), filename, {
      // The rasteriser lays the HTML out at the page's own width, so a wide
      // grid must say it is landscape or it is squeezed into 210mm.
      orientation,
      onFallback: () => print(data, opts),
    })
  }

  return { download, print }
}
