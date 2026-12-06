/**
 * earlyYearsDiagramsCore — the figures a Baby Class, Nursery or Reception
 * paper is actually made of.
 *
 * Early-years papers are mostly pictures: dotted lines and letters to trace, a
 * number chart to count along, picture sums with an answer box, "what comes
 * next?" patterns, boxes to draw a shape in. The studio could print none of
 * them — a "tracing" item from the generator came out as an ordinary question
 * with ruled lines under it. These are catalogue entries rather than new
 * question types on purpose: every renderer (the studio preview, the print
 * window, Word as vector with a raster fallback) and the export gate already
 * draw any catalogue figure, so one SVG builder per activity reaches all four
 * with nothing to keep in step.
 *
 * Three rules for every figure here:
 *
 * - **Black line art on white, always.** `col` is ignored. These are
 *   photocopied and coloured in by four-year-olds; a tinted fill turns grey on
 *   the copier and hides the line the child is meant to follow.
 * - **Big.** Strokes and pictures are sized for a child's hand, not a teacher's
 *   eye.
 * - **Everything a teacher types is escaped**, and every count is clamped, so a
 *   typo can never produce a broken figure or a 10,000-cell grid.
 *
 * Pure: no imports, no DOM. Merged into DIAGRAM_CATALOG under 'Early Years'.
 */

const INK = '#1c1612'
const GUIDE = '#888888'
const CHILD_FONT = "'Century Gothic','URW Gothic','TeX Gyre Adventor',Arial,sans-serif"

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function int(value, fallback, min, max) {
  const n = parseInt(String(value ?? '').trim(), 10)
  const v = Number.isFinite(n) ? n : fallback
  return Math.min(max, Math.max(min, v))
}

function list(value) {
  return String(value ?? '')
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function svg(w, h, body) {
  return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" width="${w}">${body}</svg>`
}

/* ── Pictures ──────────────────────────────────────────────────────────────
 * Simple outline drawings in a 100 × 100 box — outlines so a child can colour
 * them, and so they survive the photocopier. Anything not on the list is
 * printed as the WORD in a rounded box rather than guessed at.
 */
const S = `fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`

export const EARLY_PICTURES = Object.freeze({
  apple: `<path d="M50 30 C30 18 10 32 14 56 C18 80 36 92 50 84 C64 92 82 80 86 56 C90 32 70 18 50 30 Z" ${S}/><path d="M50 30 L52 14" ${S}/><path d="M53 20 C62 10 74 12 78 16 C70 22 60 24 53 20 Z" ${S}/>`,
  ball: `<circle cx="50" cy="50" r="38" ${S}/><path d="M14 40 C34 50 66 50 86 40" ${S}/><path d="M14 60 C34 70 66 70 86 60" ${S}/>`,
  star: `<polygon points="50,8 61,38 93,38 67,57 77,88 50,69 23,88 33,57 7,38 39,38" ${S}/>`,
  heart: `<path d="M50 86 C20 64 8 46 14 30 C20 14 42 12 50 30 C58 12 80 14 86 30 C92 46 80 64 50 86 Z" ${S}/>`,
  sun: `<circle cx="50" cy="50" r="20" ${S}/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
    const r = (a * Math.PI) / 180
    const x1 = 50 + Math.cos(r) * 28, y1 = 50 + Math.sin(r) * 28
    const x2 = 50 + Math.cos(r) * 44, y2 = 50 + Math.sin(r) * 44
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" ${S}/>`
  }).join('')}`,
  moon: `<path d="M62 10 C34 14 20 36 22 56 C24 78 44 92 66 90 C48 82 38 66 40 48 C42 30 52 18 62 10 Z" ${S}/>`,
  fish: `<path d="M12 50 C26 26 58 24 74 50 C58 76 26 74 12 50 Z" ${S}/><path d="M74 50 L92 32 L92 68 Z" ${S}/><circle cx="30" cy="46" r="3" fill="${INK}"/>`,
  tree: `<path d="M44 92 L44 62 L56 62 L56 92" ${S}/><path d="M50 8 C30 8 20 22 24 34 C10 38 10 58 26 62 L74 62 C90 58 90 38 76 34 C80 22 70 8 50 8 Z" ${S}/>`,
  house: `<path d="M18 46 L50 16 L82 46" ${S}/><rect x="24" y="44" width="52" height="44" ${S}/><rect x="42" y="62" width="16" height="26" ${S}/>`,
  flower: `<circle cx="50" cy="34" r="8" ${S}/>${[0, 60, 120, 180, 240, 300].map((a) => {
    const r = (a * Math.PI) / 180
    return `<circle cx="${(50 + Math.cos(r) * 17).toFixed(1)}" cy="${(34 + Math.sin(r) * 17).toFixed(1)}" r="9" ${S}/>`
  }).join('')}<path d="M50 52 L50 94" ${S}/><path d="M50 76 C38 66 28 70 26 74 C34 80 44 80 50 76" ${S}/>`,
  cup: `<path d="M20 26 L72 26 L66 86 L26 86 Z" ${S}/><path d="M72 38 C90 38 90 64 69 66" ${S}/>`,
  car: `<path d="M8 66 L8 50 L24 48 L34 30 L66 30 L78 48 L92 52 L92 66 Z" ${S}/><circle cx="28" cy="70" r="10" ${S}/><circle cx="72" cy="70" r="10" ${S}/>`,
  pencil: `<path d="M10 66 L66 10 L86 30 L30 86 L8 92 Z" ${S}/><path d="M60 16 L80 36" ${S}/><path d="M14 72 L28 86" ${S}/>`,
  leaf: `<path d="M14 86 C14 40 40 14 88 12 C86 60 60 86 14 86 Z" ${S}/><path d="M14 86 C40 60 60 40 80 20" ${S}/>`,
  egg: `<path d="M50 8 C72 8 84 46 84 62 C84 82 68 92 50 92 C32 92 16 82 16 62 C16 46 28 8 50 8 Z" ${S}/>`,
  carrot: `<path d="M40 30 L60 30 L52 94 L48 94 Z" ${S}/><path d="M50 30 L38 8 M50 30 L50 6 M50 30 L62 8" ${S}/><path d="M44 46 L52 46 M46 62 L54 62" ${S}/>`,
  banana: `<path d="M18 30 C24 70 64 86 88 70 C70 72 40 62 30 26 Z" ${S}/><path d="M18 30 L14 22" ${S}/>`,
  book: `<path d="M50 24 C38 16 22 16 10 20 L10 84 C22 80 38 80 50 88 C62 80 78 80 90 84 L90 20 C78 16 62 16 50 24 Z" ${S}/><path d="M50 24 L50 88" ${S}/>`,
  chair: `<path d="M26 10 L26 90 M74 50 L74 90 M26 50 L74 50 M26 62 L74 62" ${S}/><path d="M26 10 L74 10 L74 50" ${S}/>`,
  cat: `<circle cx="50" cy="56" r="30" ${S}/><path d="M26 38 L24 12 L44 28 M74 38 L76 12 L56 28" ${S}/><circle cx="40" cy="52" r="3" fill="${INK}"/><circle cx="60" cy="52" r="3" fill="${INK}"/><path d="M44 66 C48 70 52 70 56 66" ${S}/>`,
  dog: `<path d="M26 30 C26 18 38 12 50 12 C62 12 74 18 74 30 L74 64 C74 80 62 90 50 90 C38 90 26 80 26 64 Z" ${S}/><path d="M26 30 C14 34 10 52 18 60 L26 50 M74 30 C86 34 90 52 82 60 L74 50" ${S}/><circle cx="40" cy="46" r="3" fill="${INK}"/><circle cx="60" cy="46" r="3" fill="${INK}"/><path d="M46 62 L54 62 L50 68 Z" ${S}/>`,
  bird: `<path d="M16 54 C24 30 60 28 72 46 L90 40 L80 54 C72 72 36 78 16 54 Z" ${S}/><path d="M40 52 C48 40 60 42 62 50" ${S}/><circle cx="66" cy="44" r="2.5" fill="${INK}"/>`,
  stone: `<path d="M14 66 C10 46 28 28 48 30 C64 22 86 34 88 52 C92 70 76 84 52 82 C34 86 18 80 14 66 Z" ${S}/>`,
  key: `<circle cx="26" cy="50" r="16" ${S}/><path d="M42 50 L90 50 M78 50 L78 64 M66 50 L66 60" ${S}/>`,
  circle: `<circle cx="50" cy="50" r="38" ${S}/>`,
  square: `<rect x="14" y="14" width="72" height="72" ${S}/>`,
  triangle: `<polygon points="50,12 90,86 10,86" ${S}/>`,
  rectangle: `<rect x="6" y="26" width="88" height="48" ${S}/>`,
  oval: `<ellipse cx="50" cy="50" rx="42" ry="28" ${S}/>`,
})

export const EARLY_PICTURE_NAMES = Object.freeze(Object.keys(EARLY_PICTURES))

const PICTURE_ALIASES = { apples: 'apple', balls: 'ball', stars: 'star', fishes: 'fish', trees: 'tree', houses: 'house',
  flowers: 'flower', cups: 'cup', cars: 'car', pencils: 'pencil', leaves: 'leaf', eggs: 'egg', carrots: 'carrot',
  bananas: 'banana', books: 'book', chairs: 'chair', cats: 'cat', dogs: 'dog', birds: 'bird', hearts: 'heart' }

export function pictureKey(name) {
  const k = String(name ?? '').trim().toLowerCase()
  if (EARLY_PICTURES[k]) return k
  if (PICTURE_ALIASES[k]) return PICTURE_ALIASES[k]
  return null
}

/** One picture at (x, y), `size` wide. An unknown name prints as the word in a box. */
export function drawPicture(name, x, y, size) {
  const key = pictureKey(name)
  if (key) {
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${(size / 100).toFixed(3)})">${EARLY_PICTURES[key]}</g>`
  }
  const word = String(name ?? '').trim()
  return `<rect x="${(x + 2).toFixed(1)}" y="${(y + size * 0.2).toFixed(1)}" width="${(size - 4).toFixed(1)}" height="${(size * 0.6).toFixed(1)}" rx="8" fill="none" stroke="${INK}" stroke-width="2"/>`
    + `<text x="${(x + size / 2).toFixed(1)}" y="${(y + size * 0.58).toFixed(1)}" font-family="${CHILD_FONT}" font-size="${Math.max(12, Math.round(size * 0.24))}" text-anchor="middle" fill="${INK}">${esc(word)}</text>`
}

function answerBox(x, y, size) {
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size}" height="${size}" rx="4" fill="#ffffff" stroke="${INK}" stroke-width="2.5"/>`
}

function bigText(text, x, y, size, anchor = 'middle') {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${CHILD_FONT}" font-size="${size}" font-weight="700" text-anchor="${anchor}" fill="${INK}">${esc(text)}</text>`
}

/* ── Tracing ───────────────────────────────────────────────────────────────── */

const LINE_KINDS = ['straight', 'zigzag', 'wavy', 'curves', 'loops', 'steps', 'slant']

function linePath(kind, x0, y, width, h) {
  const top = y - h / 2, bottom = y + h / 2
  switch (kind) {
    case 'zigzag': {
      const n = 8, step = width / n
      let d = `M${x0} ${bottom}`
      for (let i = 1; i <= n; i++) d += ` L${(x0 + i * step).toFixed(1)} ${i % 2 ? top : bottom}`
      return d
    }
    case 'wavy': {
      const n = 5, step = width / n
      let d = `M${x0} ${y}`
      for (let i = 0; i < n; i++) {
        const xs = x0 + i * step
        d += ` C${(xs + step / 4).toFixed(1)} ${top} ${(xs + step * 3 / 4).toFixed(1)} ${bottom} ${(xs + step).toFixed(1)} ${y}`
      }
      return d
    }
    case 'curves': {
      const n = 6, step = width / n
      let d = `M${x0} ${bottom}`
      for (let i = 0; i < n; i++) d += ` A${(step / 2).toFixed(1)} ${h} 0 0 1 ${(x0 + (i + 1) * step).toFixed(1)} ${bottom}`
      return d
    }
    case 'loops': {
      const n = 6, step = width / n
      let d = `M${x0} ${bottom}`
      for (let i = 0; i < n; i++) {
        const xs = x0 + i * step
        d += ` C${(xs + step * 1.1).toFixed(1)} ${bottom} ${(xs + step * 1.0).toFixed(1)} ${top} ${(xs + step * 0.55).toFixed(1)} ${top}`
        d += ` C${(xs + step * 0.1).toFixed(1)} ${top} ${(xs + step * 0.2).toFixed(1)} ${bottom} ${(xs + step).toFixed(1)} ${bottom}`
      }
      return d
    }
    case 'steps': {
      const n = 6, step = width / n
      let d = `M${x0} ${bottom}`
      for (let i = 0; i < n; i++) {
        const xs = x0 + i * step
        const yy = i % 2 ? bottom : top
        d += ` L${xs.toFixed(1)} ${yy} L${(xs + step).toFixed(1)} ${yy}`
      }
      return d
    }
    case 'slant': {
      const n = 8, step = width / n
      let d = ''
      for (let i = 0; i < n; i++) d += `M${(x0 + i * step).toFixed(1)} ${bottom} L${(x0 + i * step + step * 0.6).toFixed(1)} ${top} `
      return d.trim()
    }
    default:
      return `M${x0} ${y} L${x0 + width} ${y}`
  }
}

export function normalizeLineKind(value) {
  const k = String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '')
  if (k === 'zigzag') return 'zigzag'
  if (k === 'wavy' || k === 'wave' || k === 'waves') return 'wavy'
  if (k === 'curve' || k === 'curves' || k === 'curved' || k === 'arches') return 'curves'
  if (k === 'loop' || k === 'loops' || k === 'loopy') return 'loops'
  if (k === 'step' || k === 'steps') return 'steps'
  if (k === 'slant' || k === 'slanting' || k === 'slanted') return 'slant'
  if (k === 'straight' || k === 'line' || k === 'lines') return 'straight'
  return null
}

function renderTraceLines(p) {
  const kinds = list(p.kinds).map(normalizeLineKind).filter(Boolean).slice(0, 8)
  const rows = kinds.length ? kinds : ['straight']
  const W = 560, rowH = 84, x0 = 40, width = W - x0 - 20
  let body = ''
  rows.forEach((kind, i) => {
    const y = 46 + i * rowH
    // A solid dot where the pencil starts — a four-year-old needs to know which end.
    body += `<circle cx="${x0}" cy="${kind === 'straight' || kind === 'wavy' ? y : y + 22}" r="6" fill="${INK}"/>`
    body += `<path d="${linePath(kind, x0, y, width, 44)}" fill="none" stroke="${INK}" stroke-width="3.5" stroke-dasharray="9 8" stroke-linecap="round" stroke-linejoin="round"/>`
  })
  return svg(W, 20 + rows.length * rowH, body)
}

function renderTraceText(p) {
  const items = String(p.text ?? '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 40)
  const tokens = items.length ? items : ['a']
  const copies = int(p.copies, 1, 1, 6)
  const size = String(p.size || '').toLowerCase() === 'medium' ? 52 : 72
  const W = 560
  const cell = (t) => Math.max(size * 0.8, t.length * size * 0.62) + size * 0.35
  // Lay the tokens (each repeated `copies` times) into rows that fit the width.
  const seq = []
  tokens.forEach((t) => { for (let c = 0; c < copies; c++) seq.push(t) })
  const rows = []
  let row = [], used = 0
  for (const t of seq) {
    const w = cell(t)
    if (row.length && used + w > W - 20) { rows.push(row); row = []; used = 0 }
    row.push(t); used += w
  }
  if (row.length) rows.push(row)
  const rowH = size * 1.55
  let body = ''
  rows.forEach((r, ri) => {
    const base = 20 + ri * rowH + size
    const top = base - size * 0.72, mid = base - size * 0.36
    // Handwriting guide: top line, dashed middle line, baseline.
    body += `<line x1="10" y1="${top.toFixed(1)}" x2="${W - 10}" y2="${top.toFixed(1)}" stroke="${GUIDE}" stroke-width="1"/>`
    body += `<line x1="10" y1="${mid.toFixed(1)}" x2="${W - 10}" y2="${mid.toFixed(1)}" stroke="${GUIDE}" stroke-width="1" stroke-dasharray="4 5"/>`
    body += `<line x1="10" y1="${base.toFixed(1)}" x2="${W - 10}" y2="${base.toFixed(1)}" stroke="${INK}" stroke-width="1.5"/>`
    let x = 20
    for (const t of r) {
      const w = cell(t)
      body += `<text x="${(x + w / 2).toFixed(1)}" y="${base.toFixed(1)}" font-family="${CHILD_FONT}" font-size="${size}" text-anchor="middle" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="3 4" stroke-linecap="round">${esc(t)}</text>`
      x += w
    }
  })
  return svg(W, Math.round(20 + rows.length * rowH), body)
}

/* ── Counting ──────────────────────────────────────────────────────────────── */

function parseHidden(value, from, to) {
  const raw = String(value ?? '').trim().toLowerCase()
  if (!raw || raw === 'none' || raw === 'no') return new Set()
  if (raw === 'all') {
    const all = new Set()
    for (let n = from; n <= to; n++) all.add(n)
    return all
  }
  const out = new Set()
  for (const part of raw.split(/[\s,;]+/)) {
    const range = part.match(/^(\d+)-(\d+)$/)
    if (range) {
      const a = parseInt(range[1], 10), b = parseInt(range[2], 10)
      for (let n = Math.min(a, b); n <= Math.max(a, b) && n - a < 200; n++) out.add(n)
    } else if (/^\d+$/.test(part)) {
      out.add(parseInt(part, 10))
    }
  }
  return out
}

function numberChartModel(p) {
  const from = int(p.from, 1, 0, 999)
  const to = int(p.to, 50, 0, 999)
  const issues = []
  if (to < from) issues.push({ field: 'to', message: `The chart ends at ${to}, before it starts at ${from}. Swap the two numbers.` })
  if (to - from > 119) issues.push({ field: 'to', message: 'A number chart can show up to 120 numbers. Make the range smaller.' })
  return { from, to: Math.min(Math.max(from, to), from + 119), cols: int(p.cols, 10, 2, 12), issues }
}

function renderNumberChart(p) {
  const { from, to, cols } = numberChartModel(p)
  const hidden = parseHidden(p.hide, from, to)
  const count = to - from + 1
  const rows = Math.ceil(count / cols)
  const cell = Math.min(52, Math.floor(540 / cols))
  const W = cols * cell + 4, H = rows * cell + 4
  let body = ''
  for (let i = 0; i < count; i++) {
    const n = from + i
    const x = 2 + (i % cols) * cell, y = 2 + Math.floor(i / cols) * cell
    body += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="#ffffff" stroke="${INK}" stroke-width="1.6"/>`
    if (!hidden.has(n)) body += bigText(String(n), x + cell / 2, y + cell * 0.66, Math.round(cell * 0.42))
  }
  return svg(W, H, body)
}

function renderCount(p) {
  const n = int(p.count, 5, 1, 20)
  const size = 56, perRow = Math.min(n, 6), gap = 10
  const rows = Math.ceil(n / perRow)
  const boxX = perRow * (size + gap) + 40
  const W = boxX + 80, H = Math.max(rows * (size + gap) + 10, 90)
  let body = ''
  for (let i = 0; i < n; i++) {
    body += drawPicture(p.picture, 10 + (i % perRow) * (size + gap), 6 + Math.floor(i / perRow) * (size + gap), size)
  }
  if (String(p.box ?? 'yes').toLowerCase() !== 'no') {
    body += bigText('=', boxX - 18, H / 2 + 12, 34)
    body += answerBox(boxX, H / 2 - 30, 60)
  }
  return svg(W, H, body)
}

function normalizeSign(value) {
  const s = String(value ?? '').trim().toLowerCase()
  if (s === '-' || s === '−' || s === 'minus' || s === 'take away' || s === 'subtract') return '−'
  return '+'
}

function renderPictureSum(p) {
  const a = int(p.first, 3, 0, 10)
  const b = int(p.second, 2, 0, 10)
  const sign = normalizeSign(p.sign)
  const size = 46, gap = 4
  const group = (n, x) => {
    let g = ''
    for (let i = 0; i < n; i++) g += drawPicture(p.picture, x + i * (size + gap), 12, size)
    return g
  }
  let x = 8
  let body = group(a, x)
  x += a * (size + gap) + 14
  body += bigText(sign, x + 12, 50, 40)
  x += 40
  body += group(b, x)
  x += b * (size + gap) + 14
  body += bigText('=', x + 12, 50, 40)
  x += 40
  body += answerBox(x, 8, 58)
  return svg(Math.round(x + 70), 74, body)
}

/* ── Patterns, boxes, rows ────────────────────────────────────────────────── */

function drawToken(token, x, y, size) {
  if (pictureKey(token)) return drawPicture(token, x, y, size)
  return bigText(token, x + size / 2, y + size * 0.72, Math.round(size * 0.62))
}

function renderPattern(p) {
  const items = list(p.items)
  const cycle = items.length ? items.slice(0, 6) : ['star', 'ball']
  const shown = int(p.shown, 6, 2, 12)
  const blanks = int(p.blanks, 3, 1, 6)
  const size = 52, gap = 10
  let body = ''
  for (let i = 0; i < shown; i++) body += drawToken(cycle[i % cycle.length], 8 + i * (size + gap), 8, size)
  for (let j = 0; j < blanks; j++) body += answerBox(8 + (shown + j) * (size + gap), 8, size)
  return svg(16 + (shown + blanks) * (size + gap), size + 16, body)
}

function renderDrawBoxes(p) {
  const labels = list(p.labels).slice(0, 6)
  const names = labels.length ? labels : ['Triangle', 'Circle', 'Square', 'Rectangle']
  const W = 560, boxW = (W - 10) / names.length
  const h = String(p.height || '').toLowerCase() === 'small' ? 90 : String(p.height || '').toLowerCase() === 'big' ? 170 : 130
  let body = ''
  names.forEach((label, i) => {
    const x = 5 + i * boxW
    body += `<rect x="${x.toFixed(1)}" y="5" width="${boxW.toFixed(1)}" height="${h}" fill="#ffffff" stroke="${INK}" stroke-width="2"/>`
    body += bigText(label, x + boxW / 2, h + 32, 18)
  })
  return svg(W, h + 44, body)
}

function renderPicture(p) {
  const s = String(p.size || '').toLowerCase()
  const size = s === 'small' ? 60 : s === 'big' ? 170 : 110
  const label = String(p.label ?? '').trim()
  let body = drawPicture(p.picture, 8, 8, size)
  if (label) body += bigText(label, 8 + size / 2, size + 40, 20)
  return svg(size + 16, size + (label ? 52 : 16), body)
}

function renderPictureRow(p) {
  const items = list(p.pictures).slice(0, 6)
  const row = items.length ? items : ['ball', 'star', 'cup']
  // "ball:big, ball:small" draws the same picture at two sizes — the
  // "circle the small object" item every early-years maths paper carries.
  const SIZES = { small: 44, medium: 80, big: 112 }
  const cells = row.map((entry) => {
    const [name, sizeWord] = entry.split(':').map((t) => t.trim())
    return { name, size: SIZES[String(sizeWord || '').toLowerCase()] || SIZES.medium }
  })
  const slot = Math.max(...cells.map((c) => c.size))
  const gap = 26
  const showLabels = String(p.letters ?? 'yes').toLowerCase() !== 'no'
  let body = ''
  cells.forEach((c, i) => {
    const x = 10 + i * (slot + gap)
    body += drawPicture(c.name, x + (slot - c.size) / 2, 8 + (slot - c.size), c.size)
    if (showLabels) body += bigText(`${String.fromCharCode(97 + i)}.`, x + slot / 2, slot + 40, 20)
  })
  return svg(20 + cells.length * (slot + gap), slot + (showLabels ? 50 : 16), body)
}

const PICTURE_HINT = `Picture (${EARLY_PICTURE_NAMES.slice(0, 8).join(', ')}…)`

export const EARLY_YEARS_DIAGRAMS = Object.freeze({
  early_trace_lines: {
    cat: 'Early Years', name: 'Trace the lines',
    defaults: { kinds: 'straight, zigzag, wavy', cap: '' },
    fields: [['kinds', `Lines, in order (${LINE_KINDS.join(', ')})`], ['cap', 'Caption']],
    render: (p) => renderTraceLines(p),
  },
  early_trace_text: {
    cat: 'Early Years', name: 'Trace letters / numbers',
    defaults: { text: 'a b c d e', copies: '1', size: 'big', cap: '' },
    fields: [['text', 'What to trace (letters, numbers or words, with spaces)'], ['copies', 'Times each one is repeated (1–6)'], ['size', 'Size (big / medium)'], ['cap', 'Caption']],
    render: (p) => renderTraceText(p),
  },
  early_number_chart: {
    cat: 'Early Years', name: 'Number chart',
    defaults: { from: '1', to: '50', cols: '10', hide: '', cap: '' },
    fields: [['from', 'Start at'], ['to', 'End at'], ['cols', 'Numbers in a row'], ['hide', 'Leave out (e.g. 3, 7, 12-15, or "all" for an empty chart)'], ['cap', 'Caption']],
    validate: (p) => numberChartModel(p).issues,
    render: (p) => renderNumberChart(p),
  },
  early_count: {
    cat: 'Early Years', name: 'How many? (count the pictures)',
    defaults: { picture: 'star', count: '5', box: 'yes', cap: '' },
    fields: [['picture', PICTURE_HINT], ['count', 'How many (1–20)'], ['box', 'Answer box (yes / no)'], ['cap', 'Caption']],
    render: (p) => renderCount(p),
  },
  early_picture_sum: {
    cat: 'Early Years', name: 'Picture sum',
    defaults: { picture: 'apple', first: '3', sign: '+', second: '2', cap: '' },
    fields: [['picture', PICTURE_HINT], ['first', 'First group (0–10)'], ['sign', 'Sign (+ or −)'], ['second', 'Second group (0–10)'], ['cap', 'Caption']],
    render: (p) => renderPictureSum(p),
  },
  early_pattern: {
    cat: 'Early Years', name: 'What comes next? (pattern)',
    defaults: { items: 'apple, banana', shown: '6', blanks: '3', cap: '' },
    fields: [['items', 'The repeating part (pictures or numbers, comma list)'], ['shown', 'How many are shown'], ['blanks', 'Empty boxes to fill'], ['cap', 'Caption']],
    render: (p) => renderPattern(p),
  },
  early_draw_boxes: {
    cat: 'Early Years', name: 'Draw in the boxes',
    defaults: { labels: 'Triangle, Circle, Square, Rectangle', height: 'medium', cap: '' },
    fields: [['labels', 'Box labels (comma list)'], ['height', 'Box height (small / medium / big)'], ['cap', 'Caption']],
    render: (p) => renderDrawBoxes(p),
  },
  early_picture: {
    cat: 'Early Years', name: 'One picture',
    defaults: { picture: 'ball', size: 'medium', label: '', cap: '' },
    fields: [['picture', PICTURE_HINT], ['size', 'Size (small / medium / big)'], ['label', 'Word under it (optional)'], ['cap', 'Caption']],
    render: (p) => renderPicture(p),
  },
  early_picture_row: {
    cat: 'Early Years', name: 'Row of pictures (circle one)',
    defaults: { pictures: 'stone, leaf, key, ball', letters: 'yes', cap: '' },
    fields: [['pictures', 'Pictures (comma list; add :big or :small, e.g. ball:big, ball:small)'], ['letters', 'Letters under them (yes / no)'], ['cap', 'Caption']],
    render: (p) => renderPictureRow(p),
  },
})
