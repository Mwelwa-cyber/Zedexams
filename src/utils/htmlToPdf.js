/**
 * Turn a full, print-ready HTML document string into a REAL downloaded .pdf
 * file (not a browser print dialog).
 *
 * Why this exists
 *   Every studio used to "download" a PDF by opening a popup and calling
 *   window.print() — which only shows the system print dialog ("Save as PDF"),
 *   confusing teachers who expected a file to land in Downloads, and failing
 *   outright in the Android WebView. This renders the same HTML off-screen,
 *   rasterises it with html2canvas, paginates it into A4 with jsPDF, and saves
 *   a blob. The print path stays available as a graceful fallback.
 *
 * Both heavy libraries are lazy-loaded (dynamic import) so they never touch the
 * main bundle — they're only fetched the first time a teacher exports a PDF.
 */
import { saveBlob } from './saveBlob.js'
import { toProxyImageUrl } from './imageProxy.js'
import { apiUrl, isNativePlatform } from './runtime.js'

// 210mm at 96dpi — the CSS pixel width of an A4 page. Rendering at this width
// makes the rasterised layout line up with the @page A4 print CSS. Landscape
// documents (e.g. the class attendance register) render at the long edge.
const A4_WIDTH_PX = 794
const A4_LANDSCAPE_WIDTH_PX = 1123
// About 10mm at 96dpi: the white space kept where a document runs on to
// another page.
const PAGE_MARGIN_PX = 38
// The tallest picture drawn in one go, in canvas pixels: six A4 pages at scale
// 2, about 90 MB. A longer document is drawn in parts, because one picture of
// it is more than a cheap phone's memory, or a browser's canvas, can hold.
const MAX_CANVAS_HEIGHT = 13500

const PX_PER_MM = 96 / 25.4
const PT_PER_MM = 72 / 25.4
const SHEETS_MM = { a4: [210, 297], a5: [148, 210], letter: [215.9, 279.4], legal: [215.9, 355.6] }

/**
 * Read the paper size and margins from a document's own `@page` rule. Pure.
 *
 * For documents that leave their margins to `@page` and keep rules in
 * `@media print` (the assessment paper, the Table of Specifications, the
 * results report): without it their PDF would touch the edge of the sheet.
 *
 * @returns {{format, orientation, margins: {top,right,bottom,left}, numbered, numberedBelow, firstNumbered}}
 *   margins in mm; `numbered` when the rule prints the page number at the top,
 *   `numberedBelow` when it prints it at the bottom right.
 */
export function readPageRule(html) {
  const text = String(html || '')
  const rule = /@page\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(text)?.[1] || ''
  const size = (/(?:^|[;\s])size\s*:\s*([^;}]+)/i.exec(rule)?.[1] || 'A4').trim().toLowerCase()
  const nums = [...(/(?:^|[;\s])margin\s*:\s*([^;}]+)/i.exec(rule)?.[1] || '').matchAll(/([\d.]+)mm/g)].map((m) => Number(m[1]))
  const [top = 10, right = top, bottom = top, left = right] = nums
  return {
    format: Object.keys(SHEETS_MM).find((name) => size.startsWith(name)) || 'a4',
    orientation: /\blandscape\b/.test(size) ? 'landscape' : 'portrait',
    margins: { top, right, bottom, left },
    numbered: /counter\(page\)/.test(rule.replace(/@bottom-right\s*\{[^{}]*\}/, '')),
    numberedBelow: /@bottom-right\s*\{[^{}]*counter\(page\)/.test(rule),
    firstNumbered: !/@page\s*:first\s*\{\s*@top-right\s*\{\s*content\s*:\s*none/.test(text),
  }
}

let _libsPromise = null
function loadLibs() {
  if (!_libsPromise) {
    _libsPromise = Promise.all([import('html2canvas'), import('jspdf')])
      .then(([h2c, jspdf]) => ({
        html2canvas: h2c.default || h2c,
        jsPDF: jspdf.jsPDF || jspdf.default,
      }))
      .catch((e) => {
        _libsPromise = null
        throw e
      })
  }
  return _libsPromise
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * html2canvas finds a font's baseline by putting a 1px <img> in OUR page, and
 * Tailwind makes every <img> display:block. The baseline then came out one
 * line too low and every word in the PDF sat on the line under it. This keeps
 * that one image inline while the picture is drawn. Returns the undo.
 */
export function keepBaselineProbeInline(doc) {
  const style = doc.createElement('style')
  style.setAttribute('data-pdf-baseline', '')
  style.textContent = 'body > div > img[src^="data:image/gif;base64,"]{display:inline !important}'
  doc.head.appendChild(style)
  return () => style.remove()
}

/**
 * html2canvas does not know `object-fit: contain`: it stretched every picture
 * and school badge to fill its box. The same picture is given its own shape
 * here, in the middle of the same box, so nothing else on the page moves.
 */
export function fitContainedImages(doc) {
  for (const img of doc.images || []) {
    const style = doc.defaultView.getComputedStyle(img)
    if (style.objectFit !== 'contain' || !img.naturalWidth || !img.naturalHeight) continue
    const pad = ['Top', 'Right', 'Bottom', 'Left'].map((side) => parseFloat(style[`padding${side}`]) || 0)
    const width = img.clientWidth - pad[1] - pad[3]
    const height = img.clientHeight - pad[0] - pad[2]
    const fit = Math.min(width / img.naturalWidth, height / img.naturalHeight)
    const spareX = width - img.naturalWidth * fit
    const spareY = height - img.naturalHeight * fit
    if (!(fit > 0) || (spareX < 1 && spareY < 1)) continue
    Object.assign(img.style, {
      boxSizing: 'content-box',
      width: `${width - spareX}px`, height: `${height - spareY}px`,
      maxWidth: 'none', maxHeight: 'none',
      padding: pad.map((own, i) => `${own + (i % 2 ? spareX : spareY) / 2}px`).join(' '),
    })
  }
}

/**
 * html2canvas turns the whole document into one tall picture, which has no
 * idea where a question, a table row or a line of text begins or ends. We read
 * that from the live page here, in picture pixels, so the pages can be cut in
 * the gaps.
 *
 * Returns:
 *   atomic — [{top, bottom}] blocks to keep whole (each fits on one page).
 *   lines  — [{top, bottom}] of every line of text and every picture.
 *   forced — [y] where the layout asked for a new page.
 *   tables — [{headTop, headBottom, left, right, bottom}] tables whose heading
 *            row is drawn again when they run on to another page.
 *   contentBottom — where the last visible thing ends (0 when unknown).
 * Best-effort: on any failure everything is empty and the pages are cut at a
 * fixed height.
 */
function collectBreakGeometry(idoc, scale, pageHeightPx, { keepWithNext = false } = {}) {
  const empty = { atomic: [], lines: [], forced: [], tables: [], contentBottom: 0 }
  try {
    const win = idoc.defaultView
    if (!win || typeof win.getComputedStyle !== 'function') return empty
    // The picture starts at the top of the document, not of the body.
    const toY = (clientY) => Math.round(clientY * scale)
    const box = (r) => ({ top: toY(r.top), bottom: toY(r.bottom) })
    const all = Array.from(idoc.body.querySelectorAll('*'))

    const lines = []
    const walker = idoc.createTreeWalker(idoc.body, win.NodeFilter.SHOW_TEXT)
    const range = idoc.createRange()
    while (walker.nextNode()) {
      if (!walker.currentNode.nodeValue.trim()) continue
      range.selectNodeContents(walker.currentNode)
      for (const r of range.getClientRects()) if (r.height > 0 && r.width > 0) lines.push(box(r))
    }

    const keep = []
    const forced = []
    const tables = []
    let contentBottom = 0
    for (const el of all) {
      const cs = win.getComputedStyle(el)
      const tag = el.tagName
      const b = box(el.getBoundingClientRect())
      if (cs.breakAfter === 'page' || cs.pageBreakAfter === 'always') forced.push(b.bottom)
      if (cs.breakBefore === 'page' || cs.pageBreakBefore === 'always') forced.push(b.top)
      if (b.bottom <= b.top) continue
      const isPicture = /^(img|svg|canvas)$/i.test(tag)
      if (isPicture) lines.push(b)
      const paints = isPicture || parseFloat(cs.borderBottomWidth) > 0 ||
        !/^(transparent|rgba\(\d+, \d+, \d+, 0\)|rgb\(255, 255, 255\))$/.test(cs.backgroundColor)
      if (paints) contentBottom = Math.max(contentBottom, b.bottom + scale)

      const avoid = cs.breakInside === 'avoid' || cs.pageBreakInside === 'avoid'
      // A short table row stays whole even when the layout did not ask.
      const shortRow = tag === 'TR' && b.bottom - b.top < pageHeightPx * 0.25
      if (avoid || shortRow) keep.push({ el, ...b })
      // A heading is never left alone at the foot of a page.
      if (/^H[1-6]$/.test(tag) || (keepWithNext && cs.breakAfter === 'avoid')) keep.push({ el, top: b.top, bottom: b.bottom + Math.round(28 * scale) })
      if (tag === 'THEAD') {
        const table = el.closest('table')
        const firstRow = table && table.tBodies[0] && table.tBodies[0].rows[0]
        const rowBottom = firstRow ? box(firstRow.getBoundingClientRect()).bottom : b.bottom
        keep.push({ el, top: b.top, bottom: rowBottom })
        if (table) {
          const t = table.getBoundingClientRect()
          tables.push({
            headTop: b.top, headBottom: b.bottom, bottom: toY(t.bottom),
            left: Math.floor((t.left - 1) * scale), right: Math.ceil((t.right + 1) * scale),
          })
        }
      }
    }
    for (const l of lines) contentBottom = Math.max(contentBottom, l.bottom + scale)

    // A block taller than a page cannot be kept whole, so it is left out and
    // the rows and lines inside it decide where to cut.
    const fits = keep.filter((k) => k.bottom - k.top <= pageHeightPx * 0.9)
    const atomic = fits
      .filter((k) => !fits.some((o) => o.el !== k.el && o.top <= k.top && o.bottom >= k.bottom && o.el.contains(k.el)))
      .map(({ top, bottom }) => ({ top, bottom }))
    return { atomic, lines, forced: forced.filter((y) => y > 0), tables, contentBottom }
  } catch {
    return empty
  }
}

// Route cross-origin Storage images through the same-origin proxy BEFORE
// html2canvas reads them. html2canvas(useCORS) rasterises each <img> by reading
// its pixels, which the browser blocks (or renders blank) when the Storage
// bucket's CORS config is missing/misapplied — the same root cause that drops
// diagrams from the Word download. The proxy serves the bytes same-origin so the
// canvas read always succeeds. Best-effort: any failure leaves the original src.
//
// In the Android app the page origin is https://localhost, which has no /api,
// so the live site's address is used there (apiUrl) — the proxy answers any
// origin. Returns each rewritten image with the src it had, so one the proxy
// cannot serve (it only serves our Storage bucket) goes back to its own address.
export function rewriteImagesToProxy(doc) {
  const originals = new Map()
  try {
    const origin = (typeof window !== 'undefined' && window.location && window.location.origin) || ''
    if (!origin) return originals
    for (const img of Array.from(doc.images || [])) {
      const src = img.getAttribute('src') || ''
      const proxied = toProxyImageUrl(src)
      if (!proxied) continue
      originals.set(img, src)
      img.setAttribute('src', isNativePlatform() ? apiUrl(proxied) : `${origin}${proxied}`)
    }
  } catch {
    // Never let a rewrite hiccup abort the export.
  }
  return originals
}

function waitForImages(imgs, timeout) {
  if (!imgs.length) return Promise.resolve()
  return Promise.race([
    Promise.all(
      imgs.map(
        (img) =>
          new Promise((res) => {
            img.addEventListener('load', res, { once: true })
            img.addEventListener('error', res, { once: true })
          }),
      ),
    ),
    delay(timeout),
  ])
}

// Don't start rasterising until fonts + images have settled, otherwise the
// PDF comes out with fallback fonts or blank pictures (the same bug the print
// path hit with remote Firebase Storage images).
//
// Returns the number of images that FAILED to load (error event, or settled
// with no pixel data). Callers thread this out so the studio can warn the
// teacher that figures are missing — previously a failed image and a loaded
// one were indistinguishable and the loss was silent.
export async function waitForAssets(doc, { originals = new Map(), timeout = 6000 } = {}) {
  try {
    if (doc.fonts && doc.fonts.ready) {
      await Promise.race([doc.fonts.ready, delay(timeout)])
    }
  } catch {
    // fonts.ready can reject in old engines — ignore, we still have the delay
  }
  await waitForImages(Array.from(doc.images || []).filter((img) => !img.complete), timeout)
  // Anything the proxy did not deliver gets one try at its own address.
  const restored = [...originals.keys()].filter((img) => !(img.naturalWidth > 0))
  if (restored.length) {
    const settled = waitForImages(restored, timeout)
    for (const img of restored) img.setAttribute('src', originals.get(img))
    await settled
  }
  // A broken image is `complete` with zero natural size — covers both the
  // error-event case above and images that were already broken before we
  // started waiting. Still-loading images (timeout hit) also report 0 and
  // count as failed: they'd rasterise blank.
  return Array.from(doc.images || []).filter((img) => !(img.naturalWidth > 0)).length
}

/**
 * Decide where to end the current page when slicing a tall canvas, in canvas
 * pixels. Pure (no DOM) so it can be unit-tested directly.
 *
 *   - The final page always runs to the bottom of the canvas.
 *   - An explicit page break inside the page wins outright.
 *   - Otherwise the page bottom is pulled up above any block that would
 *     straddle it, so that block flows onto the next page intact.
 *   - Then it is nudged above any line of text it would cut through, unless
 *     that would cost a large part of the page.
 *   - A block taller than a page (top at/above the page top) can't be saved,
 *     so the hard cut at `limit` stands — callers must still guard against a
 *     zero-progress result for fully-degenerate input.
 *
 * @returns {number} the canvas-pixel Y at which to end the page.
 */
export function chooseSliceBottom({ sliceTop, limit, canvasHeight, atomic = [], lines = [], forced = [] }) {
  if (limit >= canvasHeight) return canvasHeight
  const forcedCut = forced
    .filter((y) => y > sliceTop && y <= limit)
    .sort((a, b) => a - b)[0]
  if (forcedCut != null) return forcedCut
  // Moving the cut up can make it land in another block beside the first one,
  // so repeat until it is clear of all of them.
  const clearOf = (blocks, from) => {
    let cut = from
    for (let moved = true; moved;) {
      moved = false
      for (const blk of blocks) {
        if (blk.top > sliceTop && blk.top < cut && blk.bottom > cut) {
          cut = blk.top
          moved = true
        }
      }
    }
    return cut
  }
  const cut = clearOf(atomic, limit)
  const lineCut = clearOf(lines, cut)
  return cut - lineCut <= (limit - sliceTop) * 0.15 ? lineCut : cut
}

/**
 * Work out every page of the PDF from the block geometry. Pure.
 *
 * Page 1 is placed as the document drew it. Each later page starts `margin`
 * below the paper edge (a section that brings its own space after a page break
 * keeps that), a table that runs on gets its heading row again, and nothing is
 * printed after the last visible thing — so there is no blank last page.
 *
 * Two tables can stand side by side: only one that still has rows gets its
 * heading, so `across` holds the left and right edge of each.
 *
 * @returns {Array<{top, bottom, offset, head: null|{top, bottom, across: Array<{left, right}>}}>}
 */
export function planPdfPages({
  canvasHeight, pageHeightPx, margin = 0, contentBottom = 0,
  atomic = [], lines = [], forced = [], tables = [],
}) {
  const end = contentBottom > 0 ? Math.min(contentBottom, canvasHeight) : canvasHeight
  const pages = []
  let y = 0
  let afterForced = false
  for (let guard = 0; y < end - 1 && guard < 1000; guard += 1) {
    const first = pages.length === 0
    let offset = 0
    let head = null
    if (!first && afterForced) {
      const next = lines.reduce((min, l) => (l.top >= y && l.top < min ? l.top : min), Infinity)
      const gap = Number.isFinite(next) ? next - y : margin
      offset = gap < margin / 2 ? margin - gap : 0
    } else if (!first) {
      offset = margin
      const running = tables.filter((t) => t.headBottom <= y && y < t.bottom - 2)
      const table = running[0]
      if (table && table.headBottom - table.headTop < pageHeightPx * 0.3) {
        const beside = running.filter((t) => t.headTop < table.headBottom && t.headBottom > table.headTop)
        head = {
          top: table.headTop,
          bottom: Math.max(...beside.map((t) => t.headBottom)),
          across: beside.map(({ left = 0, right = Infinity }) => ({ left, right })),
        }
      }
    }
    const paperEnd = y + pageHeightPx - offset - (head ? head.bottom - head.top : 0)
    const nextForced = forced.filter((f) => f > y && f <= paperEnd).sort((a, b) => a - b)[0]
    let bottom
    if (nextForced != null) bottom = nextForced
    else if (end <= paperEnd - margin / 2) bottom = end
    else bottom = chooseSliceBottom({ sliceTop: y, limit: paperEnd - margin, canvasHeight: Infinity, atomic, lines })
    // Never stall: with no progress, take the hard cut.
    if (bottom <= y) bottom = Math.min(paperEnd, canvasHeight)
    const blank = nextForced != null && lines.length > 0 && !lines.some((l) => l.bottom > y && l.top < bottom)
    if (!blank) pages.push({ top: y, bottom, offset, head })
    y = bottom
    afterForced = nextForced != null
  }
  return pages
}

/**
 * Split the pages into runs short enough to draw as one picture each. Pure.
 * @returns {Array<{top, bottom, pages}>} canvas pixels; a short document is one run.
 */
export function planPdfRuns(pages, maxHeight = MAX_CANVAS_HEIGHT) {
  const runs = []
  for (const page of pages) {
    const run = runs[runs.length - 1]
    if (run && page.bottom - run.top <= maxHeight) {
      run.pages.push(page)
      run.bottom = page.bottom
    } else {
      runs.push({ top: page.top, bottom: page.bottom, pages: [page] })
    }
  }
  return runs
}

/** The page number and the paper code, in the margins, where print puts them. */
function drawPageFurniture(pdf, rule, footer) {
  const total = pdf.getNumberOfPages()
  const w = pdf.internal.pageSize.getWidth()
  const h = pdf.internal.pageSize.getHeight()
  const { margins } = rule
  pdf.setFont('helvetica', 'normal')
  pdf.setTextColor(85, 85, 85)
  for (let n = 1; n <= total; n += 1) {
    pdf.setPage(n)
    if (rule.numbered && (n > 1 || rule.firstNumbered)) {
      pdf.setFontSize(8.5)
      pdf.text(`Page ${n} of ${total}`, w - margins.right * PT_PER_MM, (margins.top / 2) * PT_PER_MM, { align: 'right', baseline: 'middle' })
    }
    // 7mm up is the middle of the print footer's own line (paperPageGeometry).
    const y = h - 7 * PT_PER_MM
    if (rule.numberedBelow) {
      pdf.setFontSize(8.5)
      pdf.text(`Page ${n} of ${total}`, w - margins.right * PT_PER_MM, y, { align: 'right', baseline: 'middle' })
    }
    if (footer?.center) {
      pdf.setFontSize(9.5)
      pdf.text(footer.center, w / 2, y, { align: 'center', baseline: 'middle' })
    }
    if (footer?.left) {
      pdf.setFontSize(8.5)
      pdf.text(footer.left, margins.left * PT_PER_MM, y + (footer.center ? 9 : 0), { baseline: 'middle' })
    }
  }
}

/**
 * Render an HTML document string to a PDF Blob. Throws on any failure so the
 * caller can fall back to printing.
 *
 * `pageRule: true` lays the document out as print would: sheet and margins from
 * its `@page` rule, its `@media print` rules on, page numbers when the rule has
 * them, and `footer` ({center, left}) at the foot of every page.
 */
export async function htmlToPdfBlob(source, { scale = 2, onImageFailures, orientation: wanted = 'portrait', pageRule = false, footer } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('PDF generation requires a browser environment.')
  }
  const { html2canvas, jsPDF } = await loadLibs()
  const rule = pageRule ? readPageRule(source) : null
  const html = rule ? source.replace(/@media\s+print\b/g, '@media all') : source
  const orientation = rule ? rule.orientation : wanted
  const landscape = orientation === 'landscape'
  let pageWidthPx = landscape ? A4_LANDSCAPE_WIDTH_PX : A4_WIDTH_PX
  let pageHeightCssPx = landscape ? A4_WIDTH_PX : A4_LANDSCAPE_WIDTH_PX
  if (rule) {
    const [short, long] = SHEETS_MM[rule.format]
    const { top, right, bottom, left } = rule.margins
    pageWidthPx = Math.round(((landscape ? long : short) - left - right) * PX_PER_MM)
    pageHeightCssPx = Math.floor(((landscape ? short : long) - top - bottom) * PX_PER_MM)
  }

  // A standalone iframe is the only container that honours the <style> in the
  // document's <head>; injecting the markup into a <div> would drop those rules
  // (and leak them into the host app).
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  // A scrollbar would take width from the layout.
  iframe.setAttribute('scrolling', 'no')
  // Exactly one page tall, and it stays so: some documents size a page in vh.
  iframe.style.cssText =
    `position:fixed;left:-10000px;top:0;width:${pageWidthPx}px;height:${pageHeightCssPx}px;border:0;background:#fff;`
  document.body.appendChild(iframe)
  let restoreHost = () => {}

  try {
    const idoc = iframe.contentDocument || iframe.contentWindow.document
    idoc.open()
    idoc.write(html)
    idoc.close()

    const originals = rewriteImagesToProxy(idoc)
    const failedImages = await waitForAssets(idoc, { originals })
    if (failedImages > 0 && typeof onImageFailures === 'function') {
      try {
        onImageFailures(failedImages)
      } catch {
        // caller's warning UI must never abort the export
      }
    }

    fitContainedImages(idoc)

    const target = idoc.body
    // The body, not the frame: the frame is a page tall even for a short
    // document, which used to add an empty page.
    const fullHeight = Math.max(Math.ceil(target.getBoundingClientRect().bottom), 1)

    // Read where blocks begin and end BEFORE rasterising: a picture cannot say.
    const breaks = collectBreakGeometry(idoc, scale, Math.floor(pageHeightCssPx * scale), { keepWithNext: pageRule })

    const pdf = new jsPDF({ unit: 'pt', format: rule ? rule.format : 'a4', orientation, compress: true })
    // The part of the sheet the document fills: all of it, or inside `@page`'s margins.
    const { top = 0, right = 0, bottom = 0, left = 0 } = rule ? rule.margins : {}
    const areaW = pdf.internal.pageSize.getWidth() - (left + right) * PT_PER_MM
    const areaH = pdf.internal.pageSize.getHeight() - (top + bottom) * PT_PER_MM

    // A slice placed on a page is `areaW` pt wide, so its height in pt is
    // sliceHeightPx * areaW / canvasWidth. Capping each slice at this many
    // canvas pixels keeps it inside one page.
    const canvasWidth = pageWidthPx * scale
    const pageHeightPx = Math.max(1, Math.floor((areaH * canvasWidth) / areaW))
    const pages = planPdfPages({
      canvasHeight: fullHeight * scale,
      pageHeightPx,
      margin: rule ? 0 : Math.round(PAGE_MARGIN_PX * scale),
      ...breaks,
    })
    const runs = planPdfRuns(pages)

    restoreHost = keepBaselineProbeInline(document)
    const headKey = (head) => JSON.stringify(head)
    const heads = new Map() // a table's heading row, for pages drawn in a later run
    let drawn = 0
    for (const run of runs) {
      const whole = runs.length === 1
      const from = whole ? 0 : Math.floor(run.top / scale) * scale
      const canvas = await html2canvas(target, {
        scale,
        useCORS: true,
        backgroundColor: '#ffffff',
        windowWidth: pageWidthPx,
        windowHeight: pageHeightCssPx,
        width: pageWidthPx,
        height: whole ? fullHeight : Math.ceil((run.bottom - from) / scale),
        ...(whole ? {} : { y: from / scale }),
        scrollX: 0,
        scrollY: 0,
      })
      if (!canvas.width || !canvas.height) {
        throw new Error('Rendered canvas was empty.')
      }

      for (const { head } of pages) {
        if (!head || heads.has(headKey(head)) || head.top < from || head.bottom > run.bottom) continue
        const strip = document.createElement('canvas')
        strip.width = canvas.width
        strip.height = head.bottom - head.top
        const ink = strip.getContext('2d')
        ink.fillStyle = '#ffffff'
        ink.fillRect(0, 0, strip.width, strip.height)
        for (const { left: l, right: r } of head.across) {
          const x = Math.max(0, l)
          const w = Math.min(canvas.width, r) - x
          if (w > 0) ink.drawImage(canvas, x, head.top - from, w, strip.height, x, 0, w, strip.height)
        }
        heads.set(headKey(head), strip)
      }

      for (const page of run.pages) {
        const headH = page.head ? page.head.bottom - page.head.top : 0
        const sheet = document.createElement('canvas')
        sheet.width = canvas.width
        sheet.height = Math.min(pageHeightPx, page.offset + headH + (page.bottom - page.top))
        const ctx = sheet.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, sheet.width, sheet.height)
        const height = page.bottom - page.top
        if (height > 0) {
          ctx.drawImage(canvas, 0, page.top - from, canvas.width, height, 0, page.offset + headH, canvas.width, height)
        }
        const strip = page.head && heads.get(headKey(page.head))
        if (strip) ctx.drawImage(strip, 0, page.offset)
        if (drawn > 0) pdf.addPage()
        drawn += 1
        const placedH = (sheet.height * areaW) / canvas.width
        pdf.addImage(sheet.toDataURL('image/jpeg', 0.92), 'JPEG', left * PT_PER_MM, top * PT_PER_MM, areaW, placedH, undefined, 'FAST')
        sheet.width = 0
      }
      canvas.width = 0 // give the memory back before the next part
    }
    if (rule) drawPageFurniture(pdf, rule, footer)
    return pdf.output('blob')
  } finally {
    restoreHost()
    document.body.removeChild(iframe)
  }
}

/**
 * Render HTML to a PDF and save it as `filename`. On any failure (library load,
 * rendering, tainted canvas) runs `onFallback` — typically the studio's
 * window.print() path — so the export degrades instead of dying.
 *
 * The other options are htmlToPdfBlob's (orientation, pageRule, footer).
 * `onImageFailures(count)` fires (best-effort) when `count` images in the
 * document failed to load before rasterising — the PDF still saves, but with
 * blank figure areas, so callers should surface a warning.
 *
 * Throws when neither worked — no fallback was given, or the fallback itself
 * failed (a blocked pop-up) — so the caller can say so. A silent `false` there
 * left the teacher with no file and no message.
 *
 * @returns {Promise<boolean>} true if a real PDF file was saved, false if the
 *   print fallback opened instead.
 */
export async function downloadHtmlAsPdf(html, filename, { onFallback, ...options } = {}) {
  try {
    const blob = await htmlToPdfBlob(html, options)
    await saveBlob(blob, filename)
    return true
  } catch (e) {
    try {
      console.error('[htmlToPdf] real PDF failed — falling back to print:', e)
    } catch {
      // console may be unavailable
    }
    // The Android app has no print window, so there is nothing to fall back to.
    if (typeof onFallback === 'function' && !isNativePlatform()) {
      onFallback()
      return false
    }
    throw new Error('Could not create the PDF. Please try again.', { cause: e })
  }
}
