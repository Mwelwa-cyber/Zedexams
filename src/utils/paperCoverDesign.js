/**
 * Cover pages — a full first sheet in place of the header band.
 *
 * A paper's first page is either its HEADER (the band at the top, then the
 * questions — paperHeaderDesign.js) or a COVER: the school, the test, the
 * name lines and the instructions on a sheet of their own, with the questions
 * starting on page 2. This file is the cover half. Like the header designs it
 * is pure and has no imports beyond that sibling, so it runs under plain node.
 *
 * ## One block, three renderers
 *
 * A paper that chose a cover gets ONE `cover` block where the `header`,
 * `learnerFields` and `instructions` blocks would have been
 * (`buildPaperLayout`). Everything a cover prints is a field on that block, so
 * the preview, the print window and Word cannot each work out a different
 * total or a different title.
 *
 * As with the header designs, a cover is described once as a tree
 * (`buildCoverTree`) that the print window writes as HTML and the preview
 * walks into elements, styled by one stylesheet (`COVER_DESIGN_CSS`, in
 * points). Word builds its own from the same block.
 *
 * ## The page break belongs to the cover
 *
 * The cover's root carries `break-after: page`, which is what both the printer
 * and the pagination measurement read, so no separate page-break block is
 * needed and none can be forgotten. Its `min-height` comes from the layout
 * tokens (a little under the page's content height) so the instructions sit
 * at the foot of the sheet — never `height`, and never `break-inside: avoid`:
 * a cover whose instructions run long must be allowed to spill onto a second
 * sheet rather than be pushed off the first.
 *
 * ## Only the learner's paper
 *
 * The marking key keeps its ordinary header. A cover that says "do not turn
 * this page until you are told to" has no business on the teacher's copy.
 *
 * ## Nothing borrowed
 *
 * Cover E follows the layout of a national examination's front page — a bar
 * beside the titles, numbered instructions down the page — and nothing else of
 * it: the school's own name and badge, the teacher's own instructions, no
 * council name, crest, copyright line, paper code, serial number or barcode.
 * A school test must never read as an official examination paper.
 */

import { HEADER_ACCENTS, headerDurationText, headerTreeToHtml } from './paperHeaderDesign.js'

export const DEFAULT_COVER_DESIGN = 'classic'

export const COVER_DESIGNS = Object.freeze([
  Object.freeze({ id: 'classic', letter: 'Cover A', name: 'Classic centred', hint: 'Badge on top, everything centred, instructions in a box.' }),
  Object.freeze({ id: 'framed', letter: 'Cover B', name: 'Framed', hint: 'A ruled frame round the page, with the details in a small table.' }),
  Object.freeze({ id: 'bold', letter: 'Cover C', name: 'Bold subject', hint: 'The subject as the big title, with a marks table for the teacher.' }),
  Object.freeze({ id: 'banner', letter: 'Cover D', name: 'Badge banner', hint: 'Badge and school name across the top, three boxes for time and marks.' }),
  Object.freeze({ id: 'sidebar', letter: 'Cover E', name: 'Side bar', hint: 'A thick bar beside the badge and titles, then numbered instructions.' }),
])

const COVER_IDS = new Set(COVER_DESIGNS.map((d) => d.id))

export function coverDesignMeta(id) {
  return COVER_DESIGNS.find((d) => d.id === id) || COVER_DESIGNS[0]
}

/** "Cover B · Framed". */
export function coverDesignLabel(id) {
  const meta = coverDesignMeta(id)
  return `${meta.letter} · ${meta.name}`
}

/**
 * The saved `firstPage` map, made safe to read. A paper saved before cover
 * pages existed has none, and reads as "header" — the band at the top, which
 * is what it has always had.
 */
export function normalizeFirstPage(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  return {
    kind: r.kind === 'cover' ? 'cover' : 'header',
    cover: COVER_IDS.has(r.cover) ? r.cover : DEFAULT_COVER_DESIGN,
  }
}

/** The studio form keeps the two settings as flat fields; this is the map it saves. */
export function firstPageFromForm(form = {}) {
  return normalizeFirstPage({ kind: form.firstPageKind, cover: form.coverDesign })
}

/** The reverse: a saved paper's `firstPage` back onto the form's flat fields. */
export function firstPageFormFields(saved = {}) {
  const firstPage = normalizeFirstPage(saved && saved.firstPage)
  return { firstPageKind: firstPage.kind, coverDesign: firstPage.cover }
}

/**
 * The cover a renderer should draw, or `null`.
 *
 * `null` for every paper that did not ask for a cover, and for the marking
 * key whatever the paper asked for.
 */
export function resolveCoverDesign(firstPage, mode = 'paper') {
  if (mode === 'scheme') return null
  const fp = normalizeFirstPage(firstPage)
  return fp.kind === 'cover' ? fp.cover : null
}

/** "60 minutes", or '' when the paper has no duration. */
export function coverDurationText(minutes) {
  return headerDurationText(minutes).toLowerCase()
}

/**
 * The title with the level taken off the front: "GRADE 4 END OF TERM 1 TEST -
 * 2026" → "END OF TERM 1 TEST - 2026". Covers print the level on its own line.
 * The same title, cut — never a second derivation of it.
 */
export function titleWithoutLevel(title, levelHeading) {
  const full = String(title || '').trim()
  const level = String(levelHeading || '').trim()
  if (level && full.toUpperCase().startsWith(`${level.toUpperCase()} `)) {
    return full.slice(level.length + 1).trim()
  }
  return full
}

/**
 * The teacher's General instructions as separate lines, for a numbered list.
 *
 * One line of the field is one instruction. A number, letter or bullet the
 * teacher typed at the start of a line is dropped — the cover numbers them
 * itself, and "1. 1. Answer all questions" is what printing both would give.
 */
export function coverInstructionLines(text) {
  return String(text || '')
    .split(/\r?\n+/)
    .map((raw) => raw.replace(/^\s*(?:\(?\d{1,2}[.)]|\(?[a-z][.)]|[-–—•*·])\s+/i, '').trim())
    .filter(Boolean)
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

function fieldRow(items) {
  if (!items.length) return null
  const children = []
  for (const [field, grow] of items) {
    children.push({ tag: 'span', cls: 'pcv-f-label', text: `${field.label}:` })
    children.push({ tag: 'span', cls: 'pcv-f-line', style: { flex: `${grow} 1 0` }, children: [] })
  }
  return box('pcv-name-row', children)
}

/** Name on its own row, then Class and Date sharing the next. */
function nameLines(block) {
  const byKey = Object.fromEntries((block.fields || []).map((f) => [f.key, f]))
  const rows = []
  if (byKey.name) rows.push(fieldRow([[byKey.name, 1]]))
  const second = [byKey.classField, byKey.date].filter(Boolean).map((f) => [f, 1])
  if (second.length) rows.push(fieldRow(second))
  return rows.length ? box('pcv-names', rows) : null
}

/** Name, Class and Date on one row (cover E). */
function nameLinesOneRow(block) {
  const grows = { name: 3, classField: 1, date: 1.3 }
  const items = (block.fields || []).map((f) => [f, grows[f.key] || 1])
  const row = fieldRow(items)
  return row ? box('pcv-names', [row]) : null
}

function instructionItems(block) {
  return (block.instructions || []).map((text, i) => box('pcv-instr-item', [
    { tag: 'span', cls: 'pcv-instr-n', text: `${i + 1}.` },
    { tag: 'span', cls: 'pcv-instr-text', text },
  ]))
}

function instructionBox(block, heading, cls = 'pcv-instr') {
  const items = instructionItems(block)
  if (!items.length) return null
  return box(cls, [line('div', 'pcv-instr-title', heading), box('pcv-instr-list', items)])
}

function identity(block) {
  return {
    logo: block.schoolLogoUrl
      ? { tag: 'img', cls: 'pcv-logo', attrs: { src: String(block.schoolLogoUrl), alt: '' } }
      : null,
    school: line('div', 'pcv-school', String(block.schoolName || 'YOUR SCHOOL NAME').toUpperCase()),
    motto: block.motto ? line('div', 'pcv-motto', `“${block.motto}”`) : null,
  }
}

/**
 * A cover page as a tree, or `null` for a block that is not a cover.
 */
export function buildCoverTree(block = {}) {
  if (!block || block.kind !== 'cover' || !COVER_IDS.has(block.design)) return null
  const { logo, school, motto } = identity(block)
  const time = coverDurationText(block.durationMinutes)
  const total = block.showMarks ? String(block.totalMarks || '____') : ''
  const style = { '--pcv-accent': block.accent || HEADER_ACCENTS[0].hex }
  if (Number(block.minHeightMm) > 0) style['min-height'] = `${Number(block.minHeightMm)}mm`
  const root = (children) => box(`pcv pcv-d-${block.design}`, children, { style })
  const spacer = box('pcv-spacer', [])

  if (block.design === 'classic') {
    return root([
      logo,
      school,
      motto,
      box('pcv-rule', []),
      line('div', 'pcv-test', block.testLine),
      line('div', 'pcv-subject', block.subject),
      line('div', 'pcv-level', block.levelHeading),
      line('div', 'pcv-paper', block.paperName),
      (time || total) ? box('pcv-facts', [
        time ? line('span', 'pcv-fact', `Time: ${time}`) : null,
        total ? line('span', 'pcv-fact', `Total marks: ${total}`) : null,
      ]) : null,
      nameLines(block),
      spacer,
      instructionBox(block, 'INSTRUCTIONS'),
      line('div', 'pcv-foot', 'Do not turn this page until you are told to do so.'),
    ])
  }

  if (block.design === 'framed') {
    const detail = (label, value) => (value ? box('pcv-detail', [
      line('div', 'pcv-detail-label', label),
      line('div', 'pcv-detail-value', value),
    ]) : null)
    return root([
      logo,
      school,
      motto,
      line('div', 'pcv-test', block.testLine),
      box('pcv-details', [
        detail('Subject', block.subjectLabel || block.subject),
        detail('Level', block.levelLabel || block.levelHeading),
        detail('Paper', block.paperName),
        detail('Duration', time),
        detail('Total marks', total),
      ]),
      nameLines(block),
      spacer,
      instructionBox(block, 'INSTRUCTIONS TO LEARNERS'),
    ])
  }

  if (block.design === 'bold') {
    const markRow = (label, value, cls = 'pcv-mark-row') => box(cls, [
      line('span', 'pcv-mark-label', label),
      line('span', 'pcv-mark-value', value),
    ])
    const sections = (block.sections || []).filter((s) => s && s.label)
    const teacherTable = block.showMarks
      ? box('pcv-marks', [
        line('div', 'pcv-marks-title', 'FOR THE TEACHER'),
        ...sections.map((s) => markRow(s.label, `/ ${s.marks || '____'}`)),
        markRow('Total', `/ ${block.totalMarks || '____'}`, 'pcv-mark-row pcv-mark-total'),
      ])
      : null
    return root([
      school,
      motto,
      line('div', 'pcv-test', block.testLine),
      line('div', 'pcv-subject', block.subjectLabel || block.subject),
      line('div', 'pcv-level', block.levelLabel || block.levelHeading),
      line('div', 'pcv-paper', block.paperName),
      box('pcv-rule', []),
      box('pcv-mid', [
        box('pcv-facts', [
          time ? box('pcv-fact', [line('span', 'pcv-fact-label', 'Time allowed:'), line('span', 'pcv-fact-value', time)]) : null,
          total ? box('pcv-fact', [line('span', 'pcv-fact-label', 'Total marks:'), line('span', 'pcv-fact-value', total)]) : null,
        ]),
        teacherTable,
      ]),
      nameLines(block),
      spacer,
      instructionBox(block, 'Instructions'),
    ])
  }

  if (block.design === 'banner') {
    const fact = (label, value) => box('pcv-factbox', [
      line('div', 'pcv-factbox-label', label),
      { tag: 'div', cls: 'pcv-factbox-value', text: value },
    ])
    const heading = [block.levelHeading, block.testLine].filter(Boolean).join(' · ')
    return root([
      box('pcv-top', [logo, box('pcv-id', [school, motto])]),
      box('pcv-centre', [
        line('div', 'pcv-test', heading),
        line('div', 'pcv-subject', block.subject),
        line('div', 'pcv-paper', block.paperName),
      ]),
      box('pcv-factboxes', [
        time ? fact('TIME', time) : null,
        total ? fact('TOTAL MARKS', total) : null,
        block.showMarks ? fact('SCORE', '') : null,
      ]),
      nameLines(block),
      spacer,
      instructionBox(block, 'READ THESE INSTRUCTIONS FIRST'),
    ])
  }

  // block.design === 'sidebar'
  const count = Number(block.questionCount) || 0
  return root([
    box('pcv-bar', [
      box('pcv-top', [logo, box('pcv-id', [school, line('div', 'pcv-test', block.title)])]),
      line('div', 'pcv-subject', block.subjectLabel || block.subject),
      (block.paperName || time) ? box('pcv-split', [
        { tag: 'span', cls: 'pcv-split-left', text: block.paperName || '' },
        { tag: 'span', cls: 'pcv-split-right', text: time ? time.toUpperCase() : '' },
      ]) : null,
      total ? line('div', 'pcv-total', `TOTAL MARKS: ${total}`) : null,
    ]),
    box('pcv-rule', []),
    nameLinesOneRow(block),
    instructionItems(block).length ? box('pcv-instr-list', instructionItems(block)) : null,
    line('div', 'pcv-wait', 'WAIT UNTIL YOU ARE TOLD BEFORE YOU TURN THIS PAGE.'),
    spacer,
    count > 0
      ? line('div', 'pcv-foot', `This paper has ${count} ${count === 1 ? 'question' : 'questions'}.`)
      : null,
  ])
}

/** A cover as an HTML string, for the print window. Every value is escaped. */
export function coverTreeToHtml(node) {
  return headerTreeToHtml(node)
}

/* ------------------------------------------------------------------
 * The stylesheet both HTML renderers share
 * ------------------------------------------------------------------ */

/**
 * Sizes in points. Lines take `--pcv-accent`; text is always #111 and nothing
 * is filled, so a cover prints on a black-and-white printer as it looks.
 */
export const COVER_DESIGN_CSS = `
.pcv, .pcv * { box-sizing: border-box; }
.pcv {
  --pcv-accent: #111111;
  color: #111;
  display: flex;
  flex-direction: column;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 11pt;
  line-height: 1.25;
  margin: 0;
  break-after: page;
  page-break-after: always;
}
.pcv .pcv-spacer { flex: 1 1 auto; min-height: 12pt; }
.pcv .pcv-logo { display: block; flex: none; object-fit: contain; }
.pcv .pcv-school { font-weight: 700; text-transform: uppercase; overflow-wrap: anywhere; }
.pcv .pcv-motto { font-style: italic; font-size: 10pt; margin-top: 2pt; }
.pcv .pcv-names { width: 100%; text-align: left; margin-top: 28pt; }
.pcv .pcv-name-row { display: flex; align-items: flex-end; gap: 6pt; margin-top: 14pt; }
.pcv .pcv-name-row:first-child { margin-top: 0; }
.pcv .pcv-f-label { font-weight: 700; white-space: nowrap; }
.pcv .pcv-f-line { border-bottom: 0.75pt solid #111; height: 13pt; min-width: 18pt; }
.pcv .pcv-instr-title { font-size: 10pt; font-weight: 700; letter-spacing: 0.06em; }
.pcv .pcv-instr-item { display: flex; gap: 5pt; font-size: 10.5pt; line-height: 1.45; margin-top: 2.5pt; text-align: left; }
.pcv .pcv-instr-n { flex: none; min-width: 12pt; }
.pcv .pcv-instr-text { flex: 1 1 0; min-width: 0; }

.pcv-d-classic { align-items: center; text-align: center; font-family: inherit; }
.pcv-d-classic .pcv-logo { width: 60pt; height: 60pt; margin-bottom: 8pt; }
.pcv-d-classic .pcv-school { font-size: 22pt; letter-spacing: 0.06em; line-height: 1.2; }
.pcv-d-classic .pcv-rule { width: 100%; border-top: 1.5pt solid var(--pcv-accent); margin-top: 10pt; }
.pcv-d-classic .pcv-test { font-size: 14pt; font-weight: 700; letter-spacing: 0.04em; margin-top: 28pt; }
.pcv-d-classic .pcv-subject { font-size: 26pt; font-weight: 700; line-height: 1.15; margin-top: 7pt; }
.pcv-d-classic .pcv-level { font-size: 15pt; font-weight: 700; margin-top: 5pt; }
.pcv-d-classic .pcv-paper { font-size: 12pt; font-weight: 700; margin-top: 4pt; }
.pcv-d-classic .pcv-facts { display: flex; justify-content: center; gap: 34pt; font-size: 11pt; font-weight: 700; margin-top: 18pt; }
.pcv-d-classic .pcv-f-label { text-transform: uppercase; }
.pcv-d-classic .pcv-instr { width: 100%; border: 1.1pt solid var(--pcv-accent); padding: 8pt 12pt; text-align: left; }
.pcv-d-classic .pcv-foot { font-size: 9.5pt; font-style: italic; margin-top: 8pt; }

.pcv-d-framed { align-items: center; text-align: center; font-family: inherit; border: 3pt double var(--pcv-accent); padding: 22pt 20pt 16pt; }
.pcv-d-framed .pcv-logo { width: 54pt; height: 54pt; margin-bottom: 8pt; }
.pcv-d-framed .pcv-school { font-size: 21pt; letter-spacing: 0.06em; line-height: 1.2; }
.pcv-d-framed .pcv-test {
  font-size: 13pt; font-weight: 700; letter-spacing: 0.08em; margin-top: 24pt; padding: 5pt 15pt;
  border-top: 0.75pt solid var(--pcv-accent); border-bottom: 0.75pt solid var(--pcv-accent);
}
.pcv-d-framed .pcv-details { width: 84%; border: 0.75pt solid var(--pcv-accent); font-size: 11pt; margin-top: 24pt; text-align: left; }
.pcv-d-framed .pcv-detail { display: flex; border-bottom: 0.75pt solid var(--pcv-accent); }
.pcv-d-framed .pcv-detail:last-child { border-bottom: 0; }
.pcv-d-framed .pcv-detail-label { width: 42%; padding: 6pt 8pt; border-right: 0.75pt solid var(--pcv-accent); font-weight: 700; }
.pcv-d-framed .pcv-detail-value { flex: 1 1 0; min-width: 0; padding: 6pt 8pt; overflow-wrap: anywhere; }
.pcv-d-framed .pcv-f-label { text-transform: uppercase; }
.pcv-d-framed .pcv-instr { width: 100%; border: 0.75pt solid var(--pcv-accent); padding: 8pt 12pt; text-align: left; }

.pcv-d-bold .pcv-school { font-size: 11pt; letter-spacing: 0.16em; }
.pcv-d-bold .pcv-test { font-size: 13pt; margin-top: 52pt; }
.pcv-d-bold .pcv-subject { font-size: 36pt; font-weight: 700; line-height: 1.05; margin-top: 5pt; overflow-wrap: anywhere; }
.pcv-d-bold .pcv-level { font-size: 17pt; font-weight: 700; margin-top: 7pt; }
.pcv-d-bold .pcv-paper { font-size: 12pt; font-weight: 700; margin-top: 4pt; }
.pcv-d-bold .pcv-rule { border-top: 4pt solid var(--pcv-accent); margin-top: 14pt; }
.pcv-d-bold .pcv-mid { display: flex; align-items: flex-start; gap: 17pt; margin-top: 17pt; }
.pcv-d-bold .pcv-facts { flex: 1 1 0; min-width: 0; font-size: 11pt; line-height: 1.7; }
.pcv-d-bold .pcv-fact-label { font-weight: 700; margin-right: 4pt; }
.pcv-d-bold .pcv-marks { width: 146pt; flex: none; border: 1.1pt solid var(--pcv-accent); font-size: 10pt; }
.pcv-d-bold .pcv-marks-title { padding: 4pt 7pt; border-bottom: 1.1pt solid var(--pcv-accent); font-size: 9pt; font-weight: 700; letter-spacing: 0.06em; }
.pcv-d-bold .pcv-mark-row { display: flex; border-bottom: 0.75pt solid var(--pcv-accent); }
.pcv-d-bold .pcv-mark-row:last-child { border-bottom: 0; }
.pcv-d-bold .pcv-mark-label { flex: 1 1 0; min-width: 0; padding: 4pt 7pt; border-right: 0.75pt solid var(--pcv-accent); overflow-wrap: anywhere; }
.pcv-d-bold .pcv-mark-value { width: 46pt; flex: none; padding: 4pt 7pt; text-align: right; }
.pcv-d-bold .pcv-mark-total { font-weight: 700; }
.pcv-d-bold .pcv-instr { border-top: 1.1pt solid var(--pcv-accent); padding-top: 7pt; }
.pcv-d-bold .pcv-instr-title { font-size: 10.5pt; letter-spacing: 0; }

.pcv-d-banner .pcv-top { display: flex; align-items: center; gap: 12pt; padding-bottom: 10pt; border-bottom: 1.5pt solid var(--pcv-accent); }
.pcv-d-banner .pcv-logo { width: 56pt; height: 56pt; }
.pcv-d-banner .pcv-id { flex: 1 1 0; min-width: 0; }
.pcv-d-banner .pcv-school { font-size: 20pt; line-height: 1.2; }
.pcv-d-banner .pcv-centre { text-align: center; margin-top: 44pt; }
.pcv-d-banner .pcv-test { font-size: 12pt; font-weight: 700; letter-spacing: 0.1em; }
.pcv-d-banner .pcv-subject { font-size: 27pt; font-weight: 700; line-height: 1.15; margin-top: 7pt; }
.pcv-d-banner .pcv-paper { font-size: 12pt; font-weight: 700; margin-top: 4pt; }
.pcv-d-banner .pcv-factboxes { display: flex; gap: 9pt; margin-top: 26pt; }
.pcv-d-banner .pcv-factbox { flex: 1 1 0; min-width: 0; border: 1.1pt solid var(--pcv-accent); padding: 7pt 5pt; text-align: center; }
.pcv-d-banner .pcv-factbox-label { font-size: 8.5pt; font-weight: 700; letter-spacing: 0.1em; }
.pcv-d-banner .pcv-factbox-value { font-size: 13pt; font-weight: 700; margin-top: 3pt; min-height: 17pt; }
.pcv-d-banner .pcv-f-label { text-transform: uppercase; }
.pcv-d-banner .pcv-instr { border: 1.1pt solid var(--pcv-accent); }
.pcv-d-banner .pcv-instr-title { padding: 5pt 10pt; border-bottom: 1.1pt solid var(--pcv-accent); }
.pcv-d-banner .pcv-instr-list { padding: 5pt 10pt 8pt; }

.pcv-d-sidebar .pcv-bar { border-left: 5pt solid var(--pcv-accent); padding: 0 0 9pt 10pt; }
.pcv-d-sidebar .pcv-top { display: flex; align-items: center; gap: 12pt; }
.pcv-d-sidebar .pcv-logo { width: 54pt; height: 54pt; }
.pcv-d-sidebar .pcv-id { flex: 1 1 0; min-width: 0; }
.pcv-d-sidebar .pcv-school { font-family: 'Times New Roman', 'Liberation Serif', serif; font-size: 15pt; letter-spacing: 0.04em; line-height: 1.2; }
.pcv-d-sidebar .pcv-test { font-size: 10.5pt; font-weight: 700; line-height: 1.3; margin-top: 5pt; }
.pcv-d-sidebar .pcv-subject { font-size: 24pt; font-weight: 800; line-height: 1.15; margin-top: 12pt; overflow-wrap: anywhere; }
.pcv-d-sidebar .pcv-split { display: flex; justify-content: space-between; gap: 10pt; font-size: 10.5pt; font-weight: 700; line-height: 1.3; margin-top: 10pt; text-transform: uppercase; }
.pcv-d-sidebar .pcv-total { font-size: 10.5pt; font-weight: 700; line-height: 1.3; margin-top: 4pt; }
.pcv-d-sidebar .pcv-rule { border-top: 1.5pt solid var(--pcv-accent); }
.pcv-d-sidebar .pcv-names { margin-top: 12pt; font-size: 10.5pt; }
.pcv-d-sidebar .pcv-instr-list { margin-top: 8pt; }
.pcv-d-sidebar .pcv-instr-n { font-weight: 700; min-width: 14pt; }
.pcv-d-sidebar .pcv-wait { text-align: center; font-size: 10.5pt; font-weight: 800; line-height: 1.4; margin-top: 12pt; }
.pcv-d-sidebar .pcv-foot { border-top: 1.5pt solid var(--pcv-accent); padding-top: 4pt; text-align: center; font-size: 9.5pt; font-weight: 700; line-height: 1.4; }
`
