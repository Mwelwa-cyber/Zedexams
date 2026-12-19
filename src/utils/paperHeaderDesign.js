/**
 * Paper header designs — the look a teacher picks for the top of page 1.
 *
 * The studio has always drawn one header. This adds three more a teacher can
 * choose from, and a few settings for them (title position, the colour of the
 * ruled lines, whether the school badge shows). Everything here is PURE and has
 * no imports, so it runs under plain node and every renderer can read it.
 *
 * ## The default is not a design
 *
 * `current` is the header as it was before this file existed, and it is drawn
 * by the code that has always drawn it — `PaperHeaderBlock` in the preview,
 * `renderHeader` in the print window, `headerParagraphs` in Word. A paper that
 * has never chosen a design carries NO `design` on its header block, so those
 * three functions take the path they always took and the visual gate's
 * baselines hold. `resolveHeaderDesign` returning `null` is that promise.
 *
 * ## One description, two HTML renderers
 *
 * The preview draws React and the print window writes an HTML string. Writing
 * each design twice is how the two drift, so a design is described ONCE as a
 * small tree of `{tag, cls, text, style, attrs, children}` nodes
 * (`buildHeaderDesignTree`, `buildLearnerFieldsDesignTree`). The print window
 * turns the tree into a string with `headerTreeToHtml`; `PaperBlocks.jsx` walks
 * the same tree into elements. Both style it with the SAME stylesheet,
 * `HEADER_DESIGN_CSS`, written in points — the preview sheet is sized in real
 * millimetres and scaled, so a point there is a point on paper.
 *
 * Word cannot read either, so `assessmentToDocx.js` builds its own paragraphs
 * and tables from the same block fields.
 *
 * ## The name line belongs to the design
 *
 * Design B prints Name / Class / Date / Marks as one boxed row, and design D
 * moves the marks into a box beside the title. So `buildPaperLayout` stamps the
 * design on the `learnerFields` block too, and tells the header whether a
 * marks box is wanted. Which fields show, and what they are called, still comes
 * from the paper's own settings — a design only changes how they are drawn.
 */

export const DEFAULT_HEADER_DESIGN = 'current'

/**
 * The designs, in the order the chooser shows them. The letters are the ones
 * the designs were agreed under (C was dropped), kept so a teacher who was
 * shown "design B" finds "B".
 */
export const HEADER_DESIGNS = Object.freeze([
  Object.freeze({ id: 'current', letter: 'Current', name: 'Grey band', hint: 'The header the studio has always used.' }),
  Object.freeze({ id: 'classic', letter: 'A', name: 'Classic lines', hint: 'Like the current header, with ruled lines in place of the grey band.' }),
  Object.freeze({ id: 'badge', letter: 'B', name: 'Badge on the left', hint: 'School badge and motto on the left, with the details in one boxed row.' }),
  Object.freeze({ id: 'bold', letter: 'D', name: 'Bold subject', hint: 'The subject as the big title, with a marks box on the right.' }),
])

/**
 * Line colours. Text never takes the accent — it stays black — and every
 * accent is dark enough to print as a clear line on a black-and-white printer.
 */
export const HEADER_ACCENTS = Object.freeze([
  Object.freeze({ id: 'black', label: 'Black', hex: '#111111' }),
  Object.freeze({ id: 'maroon', label: 'Maroon', hex: '#7A1F2B' }),
  Object.freeze({ id: 'navy', label: 'Navy', hex: '#1F3A5F' }),
  Object.freeze({ id: 'green', label: 'Green', hex: '#1F5A3A' }),
])

export const HEADER_TITLE_ALIGNS = Object.freeze(['left', 'centre'])

const DESIGN_IDS = new Set(HEADER_DESIGNS.map((d) => d.id))
const ACCENT_BY_ID = new Map(HEADER_ACCENTS.map((a) => [a.id, a]))

export function headerDesignMeta(id) {
  return HEADER_DESIGNS.find((d) => d.id === id) || HEADER_DESIGNS[0]
}

/** "Design B · Badge on the left", or "Current · Grey band". */
export function headerDesignLabel(id) {
  const meta = headerDesignMeta(id)
  return meta.id === DEFAULT_HEADER_DESIGN
    ? `${meta.letter} · ${meta.name}`
    : `Design ${meta.letter} · ${meta.name}`
}

/**
 * The saved `headerStyle` map, made safe to read. Anything missing or unknown
 * falls back to the default, so a paper saved before this existed — which has
 * no `headerStyle` at all — reads as the current header with a black accent
 * and its badge showing.
 */
export function normalizeHeaderStyle(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  return {
    design: DESIGN_IDS.has(r.design) ? r.design : DEFAULT_HEADER_DESIGN,
    titleAlign: HEADER_TITLE_ALIGNS.includes(r.titleAlign) ? r.titleAlign : 'auto',
    accent: ACCENT_BY_ID.has(r.accent) ? r.accent : 'black',
    showBadge: r.showBadge !== false,
  }
}

/** The studio form keeps the four settings as flat fields; this is the map it saves. */
export function headerStyleFromForm(form = {}) {
  return normalizeHeaderStyle({
    design: form.headerDesign,
    titleAlign: form.headerTitleAlign,
    accent: form.headerAccent,
    showBadge: form.headerShowBadge,
  })
}

/** The reverse: a saved paper's `headerStyle` back onto the form's flat fields. */
export function headerFormFields(saved = {}) {
  const style = normalizeHeaderStyle(saved && saved.headerStyle)
  return {
    headerDesign: style.design,
    headerTitleAlign: style.titleAlign,
    headerAccent: style.accent,
    headerShowBadge: style.showBadge,
  }
}

/**
 * Where the title sits when the teacher has not said. A and B centre it, as
 * the current header does; D is a left-aligned design.
 */
export function resolveTitleAlign(style) {
  const s = normalizeHeaderStyle(style)
  if (s.titleAlign !== 'auto') return s.titleAlign
  return s.design === 'bold' ? 'left' : 'centre'
}

export function headerAccentHex(accentId) {
  return (ACCENT_BY_ID.get(accentId) || HEADER_ACCENTS[0]).hex
}

/**
 * The design a renderer should draw, or `null` for the current header.
 *
 * `null` is the important return: it is what keeps every existing paper on the
 * code path it has always taken.
 */
export function resolveHeaderDesign(style) {
  const s = normalizeHeaderStyle(style)
  if (s.design === DEFAULT_HEADER_DESIGN) return null
  return {
    id: s.design,
    titleAlign: resolveTitleAlign(s),
    accent: headerAccentHex(s.accent),
  }
}

/** Does this design draw the name line itself (rather than the standard rows)? */
export function designDrawsLearnerFields(designId) {
  return designId === 'badge' || designId === 'bold'
}

/** "60 MINUTES", or '' when the paper has no duration. */
export function headerDurationText(minutes) {
  const n = Math.round(Number(minutes))
  if (!Number.isFinite(n) || n <= 0) return ''
  return `${n} ${n === 1 ? 'MINUTE' : 'MINUTES'}`
}

/* ------------------------------------------------------------------
 * The trees
 * ------------------------------------------------------------------ */

function box(cls, children, extra = {}) {
  return { tag: 'div', cls, children: (children || []).filter(Boolean), ...extra }
}

function line(tag, cls, text) {
  const value = String(text ?? '').trim()
  return value ? { tag, cls, text: value } : null
}

function schoolLines(block) {
  const addressLine = [block.address, block.emisNumber ? `EMIS: ${block.emisNumber}` : '']
    .filter(Boolean)
    .join(' · ')
  return {
    school: line('div', 'phd-school', String(block.schoolName || 'YOUR SCHOOL NAME').toUpperCase()),
    address: line('div', 'phd-address', addressLine),
    motto: block.motto ? line('div', 'phd-motto', `“${block.motto}”`) : null,
    logo: block.schoolLogoUrl
      ? { tag: 'img', cls: 'phd-logo', attrs: { src: String(block.schoolLogoUrl), alt: '' } }
      : null,
  }
}

/**
 * The header of a paper that chose design A, B or D, as a tree. `null` for the
 * current header — the caller then draws it the way it always has.
 */
export function buildHeaderDesignTree(block = {}) {
  const design = block && block.design
  if (!design || !DESIGN_IDS.has(design.id) || design.id === DEFAULT_HEADER_DESIGN) return null
  const align = design.titleAlign === 'left' ? 'left' : 'centre'
  const { school, address, motto, logo } = schoolLines(block)
  const time = headerDurationText(design.durationMinutes)
  const root = (children) => box(
    `phd phd-d-${design.id} phd-a-${align}`,
    children,
    { style: { '--phd-accent': design.accent || HEADER_ACCENTS[0].hex } },
  )

  if (design.id === 'classic') {
    return root([
      box('phd-band', [
        logo,
        school,
        address,
        motto,
        line('div', 'phd-title', block.title),
        line('div', 'phd-subject', block.subject),
        line('div', 'phd-paper', block.paperName),
      ]),
    ])
  }

  if (design.id === 'badge') {
    return root([
      box('phd-top', [logo, box('phd-id', [school, motto, address])]),
      box('phd-rule-row', [
        line('span', 'phd-title', block.title),
        time ? line('span', 'phd-time', `TIME: ${time}`) : null,
      ]),
      line('div', 'phd-subject', block.subject),
      line('div', 'phd-paper', block.paperName),
    ])
  }

  // design.id === 'bold'
  const marksBox = design.marksBox
    ? box('phd-marks-box', [
      line('div', 'phd-marks-label', String(design.marksBox.label || 'Marks').toUpperCase()),
      line('div', 'phd-marks-total', `/ ${design.marksBox.total || '____'}`),
    ])
    : null
  return root([
    box('phd-top', [
      logo,
      box('phd-id', [
        school,
        motto,
        line('div', 'phd-subject', design.subjectLabel || block.subject),
        line('div', 'phd-title', [block.title, time].filter(Boolean).join(' · ')),
        line('div', 'phd-paper', block.paperName),
      ]),
      marksBox,
    ]),
    box('phd-thick-rule', []),
  ])
}

function fieldLabel(block, key, fallback) {
  const labels = (block && block.labels) || {}
  return String(labels[key] || fallback)
}

/**
 * The name line of a paper that chose design B or D, as a tree.
 *
 * Returns `null` when the design leaves the standard rows alone (current, A) —
 * and ALSO when the design draws them but every field is switched off. Callers
 * tell the two apart with `designDrawsLearnerFields(block.design?.id)`: in the
 * second case they must draw nothing, not fall back to the standard rows.
 */
export function buildLearnerFieldsDesignTree(block = {}) {
  const design = block && block.design
  if (!design || !designDrawsLearnerFields(design.id)) return null
  const style = { '--phd-accent': design.accent || HEADER_ACCENTS[0].hex }

  if (design.id === 'badge') {
    const cell = (text, grow) => ({
      tag: 'div',
      cls: 'phd-cell',
      style: { flex: `${grow} 1 0` },
      children: [{ tag: 'span', cls: 'phd-cell-label', text }],
    })
    const cells = []
    if (block.name) cells.push(cell(`${fieldLabel(block, 'name', 'Name')}:`, 3))
    if (block.classField) cells.push(cell(`${fieldLabel(block, 'classField', 'Class')}:`, 1.2))
    if (block.date) cells.push(cell(`${fieldLabel(block, 'date', 'Date')}:`, 1.5))
    if (block.marks) {
      const marks = cell(`${fieldLabel(block, 'marks', 'Marks')}:`, 1.8)
      marks.children.push({ tag: 'span', cls: 'phd-cell-total', text: `/ ${block.totalMarks || '____'}` })
      cells.push(marks)
    }
    if (!cells.length) return null
    return { tag: 'div', cls: 'phd-fields phd-fields-boxed', style, children: cells }
  }

  // design.id === 'bold' — ruled lines; the marks sit in the header's box.
  const parts = []
  const field = (text, grow) => {
    parts.push({ tag: 'span', cls: 'phd-f-label', text })
    parts.push({ tag: 'span', cls: 'phd-f-line', style: { flex: `${grow} 1 0` }, children: [] })
  }
  if (block.name) field(`${fieldLabel(block, 'name', 'Name')}:`, 3)
  if (block.classField) field(`${fieldLabel(block, 'classField', 'Class')}:`, 1)
  if (block.date) field(`${fieldLabel(block, 'date', 'Date')}:`, 1.4)
  if (!parts.length) return null
  return { tag: 'div', cls: 'phd-fields phd-fields-lines', style, children: parts }
}

/* ------------------------------------------------------------------
 * Tree → HTML (the print window)
 * ------------------------------------------------------------------ */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function styleText(style) {
  return Object.entries(style || {})
    .map(([key, value]) => `${key}:${value}`)
    .join(';')
}

/**
 * A tree as an HTML string. Every value is escaped — school names, mottos and
 * field labels are typed by teachers, and the logo URL is stored text.
 */
export function headerTreeToHtml(node) {
  if (!node) return ''
  const attrs = []
  if (node.cls) attrs.push(`class="${escapeHtml(node.cls)}"`)
  if (node.style) attrs.push(`style="${escapeHtml(styleText(node.style))}"`)
  for (const [key, value] of Object.entries(node.attrs || {})) {
    attrs.push(`${key}="${escapeHtml(value)}"`)
  }
  const open = `<${node.tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`
  if (node.tag === 'img') return open
  const inner = node.text != null
    ? escapeHtml(node.text)
    : (node.children || []).map(headerTreeToHtml).join('')
  return `${open}${inner}</${node.tag}>`
}

/* ------------------------------------------------------------------
 * The stylesheet both HTML renderers share
 * ------------------------------------------------------------------ */

/**
 * Sizes are in points. Lines take `--phd-accent`; text is always #111. No
 * background fills anywhere, so every design prints the same on a
 * black-and-white printer as it looks on screen.
 */
export const HEADER_DESIGN_CSS = `
.phd, .phd * { box-sizing: border-box; }
.phd {
  --phd-accent: #111111;
  color: #111;
  font-family: Arial, Helvetica, sans-serif;
  line-height: 1.2;
  margin: 0 0 9pt;
  break-inside: avoid;
  page-break-inside: avoid;
}
.phd .phd-logo { display: block; flex: none; object-fit: contain; }
.phd .phd-school { font-weight: 700; text-transform: uppercase; overflow-wrap: anywhere; }
.phd .phd-motto { font-size: 8.5pt; font-style: italic; margin-top: 1.5pt; }
.phd .phd-address { font-size: 8.5pt; letter-spacing: 0.02em; margin-top: 1.5pt; }

.phd-d-classic { font-family: inherit; }
.phd-d-classic .phd-band {
  border-top: 2.25pt double var(--phd-accent);
  border-bottom: 2.25pt double var(--phd-accent);
  padding: 7pt 0;
  text-align: center;
}
.phd-d-classic.phd-a-left .phd-band { text-align: left; }
.phd-d-classic .phd-logo { height: 40pt; max-width: 100%; margin: 0 auto 4pt; }
.phd-d-classic.phd-a-left .phd-logo { margin-left: 0; }
.phd-d-classic .phd-school { font-size: 16pt; letter-spacing: 0.04em; }
.phd-d-classic .phd-title { font-size: 10pt; font-weight: 700; margin-top: 3pt; text-transform: uppercase; }
.phd-d-classic .phd-subject { font-size: 11pt; font-weight: 700; margin-top: 1.5pt; }
.phd-d-classic .phd-paper { font-size: 10pt; font-weight: 700; margin-top: 1.5pt; text-transform: uppercase; }

.phd-d-badge .phd-top { display: flex; align-items: center; gap: 9pt; }
.phd-d-badge .phd-logo { width: 46pt; height: 46pt; }
.phd-d-badge .phd-id { flex: 1 1 0; min-width: 0; }
.phd-d-badge .phd-school { font-size: 15pt; }
.phd-d-badge .phd-rule-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 10pt;
  border-top: 1.5pt solid var(--phd-accent);
  margin-top: 6pt;
  padding-top: 4.5pt;
  font-size: 9pt;
  font-weight: 700;
  text-transform: uppercase;
}
.phd-d-badge .phd-time { white-space: nowrap; }
.phd-d-badge .phd-subject { font-size: 12pt; font-weight: 700; letter-spacing: 0.06em; margin-top: 4.5pt; text-align: center; }
.phd-d-badge .phd-paper { font-size: 10pt; font-weight: 700; margin-top: 1.5pt; text-align: center; text-transform: uppercase; }
.phd-d-badge.phd-a-left .phd-subject,
.phd-d-badge.phd-a-left .phd-paper { text-align: left; }

.phd-d-bold .phd-top { display: flex; align-items: flex-end; gap: 9pt; }
.phd-d-bold .phd-logo { width: 40pt; height: 40pt; align-self: center; }
.phd-d-bold .phd-id { flex: 1 1 0; min-width: 0; }
.phd-d-bold.phd-a-centre .phd-id { text-align: center; }
.phd-d-bold .phd-school { font-size: 9pt; letter-spacing: 0.14em; }
.phd-d-bold .phd-subject { font-size: 21pt; font-weight: 700; line-height: 1.15; margin-top: 1.5pt; overflow-wrap: anywhere; }
.phd-d-bold .phd-title { font-size: 9pt; margin-top: 2pt; }
.phd-d-bold .phd-paper { font-size: 9pt; font-weight: 700; margin-top: 1.5pt; text-transform: uppercase; }
.phd-d-bold .phd-marks-box {
  flex: none;
  min-width: 58pt;
  border: 1.5pt solid var(--phd-accent);
  padding: 3pt 5pt 4.5pt;
  text-align: center;
}
.phd-d-bold .phd-marks-label { font-size: 7.5pt; font-weight: 700; letter-spacing: 0.1em; white-space: nowrap; }
.phd-d-bold .phd-marks-total { font-size: 13pt; font-weight: 700; margin-top: 7pt; text-align: right; }
.phd-d-bold .phd-thick-rule { border-top: 3pt solid var(--phd-accent); margin-top: 6pt; }

.phd-fields, .phd-fields * { box-sizing: border-box; }
.phd-fields {
  --phd-accent: #111111;
  color: #111;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 9pt;
  line-height: 1.2;
  margin: 0 0 12pt;
  break-inside: avoid;
  page-break-inside: avoid;
}
.phd-fields-boxed { display: flex; border: 0.75pt solid var(--phd-accent); }
.phd-fields-boxed .phd-cell {
  display: flex;
  justify-content: space-between;
  gap: 6pt;
  min-width: 0;
  min-height: 21pt;
  padding: 4.5pt 6pt;
  border-right: 0.75pt solid var(--phd-accent);
  font-weight: 700;
}
.phd-fields-boxed .phd-cell:last-child { border-right: 0; }
.phd-fields-boxed .phd-cell-total { white-space: nowrap; }
.phd-fields-lines { display: flex; align-items: flex-end; gap: 6pt; margin-top: 3pt; }
.phd-fields-lines .phd-f-label { font-weight: 700; white-space: nowrap; }
.phd-fields-lines .phd-f-line { border-bottom: 0.75pt solid #111; height: 12pt; min-width: 15pt; }
`
