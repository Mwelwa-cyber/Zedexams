/**
 * One School Based Assessment task as a Word document, in the standard SBA look.
 *
 * Built from the same data the preview and the PDF draw (`buildSbaSheet` /
 * `buildSbaScheme`), so the three say the same thing. The teacher's copy adds
 * the marking scheme as a section of its own, which starts on a new page. The
 * paper's code and the page number are in the footer of every page.
 *
 * No ZedExams mark is printed on it, on any plan (the owner's decision).
 */

import { saveBlob } from '../../utils/saveBlob.js'
import {
  AlignmentType, BorderStyle, Document, Footer, HeightRule, LeaderType, LineRuleType, Packer,
  PageNumber, Paragraph, Table, TableCell, TableLayoutType, TableRow, TabStopType, TextRun,
  VerticalAlign, WidthType,
} from 'docx'
import { isNumberedFigure } from '../../../functions/shared/sba/sbaSheetCore.js'
import { buildSbaScheme, buildSbaSheet } from '../../shared/utils/sbaTaskToPaper.js'
import { diagramImageRun, sanitizeXmlText } from '../../utils/assessmentToDocx.js'

const twip = (mm) => Math.round(mm * 56.6929)
const WIDTH = twip(176) // A4 less the 17mm either side
const STEP = twip(8) // where a question's words start, after its number
const GREY = 'ECECEC'
const SERIF = 'Times New Roman'
const SANS = 'Arial'

const LINE = { style: BorderStyle.SINGLE, size: 6, color: '111111' }
const NONE = { style: BorderStyle.NONE, size: 0, color: 'auto' }
const BOXED = { top: LINE, bottom: LINE, left: LINE, right: LINE }
const BARE = { top: NONE, bottom: NONE, left: NONE, right: NONE }

const say = (value, opts = {}) => new TextRun({ text: sanitizeXmlText(String(value ?? '')), size: 23, font: SERIF, ...opts })
const sans = (value, opts = {}) => say(value, { font: SANS, bold: true, size: 19, ...opts })
const runsOf = (runs, opts) => runs.map((r) => say(r.text, { bold: r.bold, italics: r.italic, ...opts }))
const para = (children, opts = {}) => new Paragraph({ children: [children].flat(), spacing: { after: 60 }, ...opts })
const gap = (after = 0, keepNext = true) => new Paragraph({ keepNext, children: [say('', { size: 2 })], spacing: { before: 0, after, line: 40, lineRule: LineRuleType.EXACT } })
const ruleTo = (from) => ({ tabStops: [{ type: TabStopType.RIGHT, position: WIDTH, leader: LeaderType.UNDERSCORE }], indent: { left: from } })

// 8.5mm from one rule to the next: room for a Grade 4 hand. As space above an
// ordinary line, because Word and LibreOffice draw an exact line height apart.
const RULED = { before: 216, after: 0, line: 266, lineRule: LineRuleType.AT_LEAST }

/** Ruled lines to write on, running to the right-hand margin. */
const ruledLines = (n, left, keep = true) => Array.from({ length: n }, (_, i) => para([say('\t')], {
  ...ruleTo(left), keepNext: keep && i < n - 1,
  spacing: RULED,
}))
const fieldLine = (label, left) => para([say(`${label}: `), say('\t')], {
  ...ruleTo(left), spacing: RULED,
})

function boxTable(children, { left = 0, height, fill, borders = BOXED, margins } = {}) {
  return new Table({
    width: { size: WIDTH - left, type: WidthType.DXA },
    indent: { size: left, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [WIDTH - left],
    rows: [new TableRow({
      cantSplit: Boolean(height),
      ...(height ? { height: { value: height, rule: HeightRule.EXACT } } : {}),
      children: [new TableCell({
        width: { size: WIDTH - left, type: WidthType.DXA },
        borders,
        margins: margins || { top: 80, bottom: 80, left: 180, right: 180 },
        ...(fill ? { shading: { fill, color: 'auto' } } : {}),
        children,
      })],
    })],
  })
}

const emptyBox = (label, mm, left) => [
  gap(60),
  boxTable([para([say(label, { italics: true, size: 18, color: '444444' })])], { left, height: twip(mm), margins: { top: 40, bottom: 0, left: 100, right: 100 } }),
  gap(40),
]

/** A grid whose columns are `weights` wide. Cells are strings or paragraph lists. */
function grid(headers, rows, { left = 0, weights, size = 22, rowHeight = twip(7), top = false, totalRow } = {}) {
  // A short grid stays on one page; a long one breaks between rows.
  const together = rows.length <= 12 && !top
  const count = Math.max(headers.length, ...rows.map((r) => r.length))
  const shares = weights || Array(count).fill(1)
  const all = shares.reduce((a, b) => a + b, 0)
  const widths = shares.map((w) => Math.floor(((WIDTH - left) * w) / all))
  const cell = (content, i, opts = {}) => new TableCell({
    width: { size: opts.span ? widths.slice(0, opts.span).reduce((a, b) => a + b, 0) : widths[i], type: WidthType.DXA },
    borders: BOXED,
    verticalAlign: top ? VerticalAlign.TOP : VerticalAlign.CENTER,
    margins: { top: 45, bottom: 45, left: 110, right: 110 },
    ...(opts.span ? { columnSpan: opts.span } : {}),
    ...(opts.fill ? { shading: { fill: GREY, color: 'auto' } } : {}),
    children: Array.isArray(content) ? content : [para([opts.head
      ? sans(content) : say(content, { size, bold: opts.bold })], { spacing: { after: 0 }, alignment: opts.align, keepNext: together && !opts.last })],
  })
  return new Table({
    width: { size: WIDTH - left, type: WidthType.DXA },
    indent: { size: left, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: widths,
    rows: [
      ...(headers.length ? [new TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, i, { head: true, fill: true })) })] : []),
      ...rows.map((r, n) => new TableRow({
        cantSplit: true, height: { value: rowHeight, rule: HeightRule.ATLEAST },
        children: r.map((c, i) => cell(c, i, { last: n === rows.length - 1 })),
      })),
      ...(totalRow ? [new TableRow({
        cantSplit: true,
        children: [cell('TOTAL', 0, { span: count - 1, fill: true, bold: true }), cell(String(totalRow), count - 1, { fill: true, bold: true, align: AlignmentType.CENTER })],
      })] : []),
    ],
  })
}

async function figure(f, stats) {
  if (!f) return []
  const { run, unresolved } = await diagramImageRun(f, { maxWidth: 520, maxHeight: isNumberedFigure(f) || /label/.test(String(f.params?.labels || '')) ? 340 : 196 })
  if (run) return [para([run], { alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 80, after: 80 } })]
  if (unresolved) stats.missingFigures.push(unresolved)
  return [para([say('[The picture could not be added.]', { italics: true })], { alignment: AlignmentType.CENTER })]
}

/** Blocks that stand under a question, at `left`. */
function blocks(list, left, { size, keepNext } = {}) {
  return (list || []).flatMap((b) => {
    if (b.t === 'p') return [para(runsOf(b.runs, size && { size }), { indent: { left }, keepNext })]
    if (b.t === 'list') {
      return b.items.map((item, i) => para([say(`${b.ordered ? `${i + 1}.` : '•'}\t`, size && { size }), ...runsOf(item, size && { size })], {
        indent: { left: left + 340, hanging: 340 }, tabStops: [{ type: TabStopType.LEFT, position: left + 340 }], spacing: { after: 30 },
      }))
    }
    if (b.t === 'table') return [gap(40), grid(b.headers, b.rows, { left }), gap(60, false)]
    if (b.t === 'field') return [fieldLine(b.label, left)]
    if (b.t === 'lines') return ruledLines(b.n, left)
    return []
  })
}

function space(s, left) {
  if (s?.kind === 'lines') return ruledLines(s.n, left)
  if (s?.kind === 'working') return [...emptyBox('Working', s.mm, left), fieldLine('Answer', left)]
  if (s?.kind === 'drawing') return emptyBox('Draw here', s.mm, left)
  return []
}

/** "1.  words …                [2]": number, words, marks at the right margin. */
function stem(label, list, marks, left, { bold } = {}) {
  const words = []
  const rest = []
  list.forEach((b) => (rest.length || b.t !== 'p' ? rest : words).push(b))
  const lead = words.length ? words : [{ t: 'p', runs: [] }]
  const out = lead.map((b, i) => para([
    ...(i === 0 ? [say(`${label}\t`, { bold })] : []),
    ...runsOf(b.runs),
    ...(marks && i === lead.length - 1 ? [say(`\t[${marks}]`, { bold: true })] : []),
  ], {
    indent: { left: left + STEP, ...(i === 0 ? { hanging: STEP } : {}), ...(marks ? { right: twip(9) } : {}) },
    tabStops: [{ type: TabStopType.LEFT, position: left + STEP }, { type: TabStopType.RIGHT, position: WIDTH }],
    spacing: { before: i === 0 ? 120 : 0, after: 60 },
    keepNext: true,
    keepLines: true,
  }))
  return [...out, ...blocks(rest, left + STEP)]
}

const heading = (value, before = 220) => para([sans(value, { size: 21 })], {
  spacing: { before, after: 100 }, keepNext: true, border: { bottom: { ...LINE, space: 3 } },
})

function banner(b, { left, right, name }) {
  const centre = (child, before) => para([child], { alignment: AlignmentType.CENTER, spacing: { before, after: 0 } })
  return [
    boxTable([
      centre(sans((b.school || 'YOUR SCHOOL NAME').toUpperCase(), { size: 28 }), 0),
      centre(sans(b.line.join('  ·  ').toUpperCase(), { size: 19 }), 80),
      ...(b.subject ? [centre(sans(b.subject.toUpperCase(), { size: 42 }), 120)] : []),
      centre(sans((name || b.task).toUpperCase(), { size: 22 }), 80),
    ], { fill: GREY, borders: BARE, margins: { top: 140, bottom: 160, left: 200, right: 200 } }),
    para([sans(left.toUpperCase()), sans(`\t${right.toUpperCase()}`)], {
      tabStops: [{ type: TabStopType.RIGHT, position: WIDTH }], spacing: { before: 120, after: 120 }, border: { bottom: { ...LINE, size: 8, space: 4 } },
    }),
  ]
}

function whoLine(first, second, end, at) {
  return para([say(`${first} `, { bold: true }), say('\t'), say(`   ${second} `, { bold: true }), say('\t'), ...(end ? [say(` ${end}`, { bold: true })] : [])], {
    tabStops: [
      { type: TabStopType.LEFT, position: at, leader: LeaderType.UNDERSCORE },
      { type: TabStopType.LEFT, position: WIDTH - (end ? 620 : 0), leader: LeaderType.UNDERSCORE },
    ],
    spacing: { before: 120, after: 60 },
  })
}

async function sheetChildren(sheet, stats) {
  const out = [
    ...banner(sheet.band, { left: sheet.kind, right: sheet.time ? `Time: ${sheet.time}` : '' }),
    whoLine('NAME:', 'DATE:', '', twip(112)),
    whoLine('CLASS:', 'MARKS:', `/ ${sheet.total ?? '____'}`, twip(112)),
    gap(80),
  ]
  if (sheet.instructions.length) {
    out.push(boxTable([
      para([sans('INSTRUCTIONS', { size: 20 })], { spacing: { after: 40 } }),
      ...blocks([{ t: 'list', ordered: true, items: sheet.instructions.map((text) => [{ text }]) }], 0, { size: 22 }),
    ]), gap(120))
  }
  if (sheet.notesBox) out.push(...emptyBox('Notes', 42, 0), gap(60, false))
  if (sheet.stimulus) {
    out.push(boxTable([...blocks(sheet.stimulus.blocks, 0, { size: 22 }), ...await figure(sheet.stimulus.figure, stats)]), gap(80))
  }
  if (sheet.brief.length) out.push(heading('YOUR TASK'), ...blocks(sheet.brief, 0))
  for (const q of sheet.questions) {
    if (q.section) out.push(heading(q.section.toUpperCase()))
    out.push(...stem(`${q.number}.`, q.blocks, q.parts.some((p) => p.marks) ? 0 : q.marks, 0, { bold: true }))
    out.push(...await figure(q.figure, stats))
    if (q.table) out.push(gap(40), grid(q.table.headers, q.table.rows, { left: STEP }), gap(60, false))
    q.parts.forEach((p) => {
      out.push(...stem(`(${p.label})`, p.blocks, p.marks, STEP))
      if (p.table) out.push(gap(40), grid(p.table.headers, p.table.rows, { left: STEP * 2 }), gap(60, false))
      out.push(...space(p.space, STEP * 2))
    })
    out.push(...space(q.space, STEP))
  }
  if (sheet.writingLines) out.push(...ruledLines(sheet.writingLines, 0, false))
  out.push(para([sans('END OF PAPER', { size: 20 })], {
    alignment: AlignmentType.CENTER, spacing: { before: 360, after: 0 }, border: { top: { ...LINE, space: 6 } },
  }))
  return out
}

const listed = (items, ordered) => blocks([{ t: 'list', ordered, items: items.map((text) => [{ text }]) }], 0, { size: 21 })

function schemeChildren(scheme) {
  const small = { size: 20 }
  const centre = (value) => [para([say(value ? String(value) : '', { ...small, bold: true })], { alignment: AlignmentType.CENTER, spacing: { after: 0 } })]
  const inner = twip(176 * 0.4) - 220
  const out = [...banner(scheme.band, { left: scheme.band.task, right: 'Teacher’s copy', name: 'Marking scheme' })]
  if (scheme.assesses.length) {
    out.push(para(scheme.assesses.flatMap(([k, v]) => [say(`${k}: `, { size: 19, bold: true }), say(`${v}   `, { size: 19 })])))
  }
  if (scheme.run.length) out.push(heading('BEFORE AND DURING THE TASK', 160), ...listed(scheme.run, false))
  if (scheme.readAloud.length) out.push(heading('READ THIS ALOUD', 160), boxTable(blocks(scheme.readAloud, 0, { size: 22 })))
  if (scheme.rows.length) {
    out.push(heading('ANSWERS AND MARKS', 160), grid(['No.', 'Answer', 'What earns the marks', 'Marks'], scheme.rows.map((r) => [
      centre(r.no),
      r.blocks.length ? answerCell(r.blocks, small) : [para([say('Mark by the points.', small)], { spacing: { after: 0 } })],
      r.points.length
        ? r.points.map((p) => para([say(p.text, small), ...(p.marks ? [say(`\t${p.marks}`, small)] : [])], {
          tabStops: [{ type: TabStopType.RIGHT, position: inner }], spacing: { after: 20 },
        }))
        : [para([say('Correct answer', small)], { spacing: { after: 0 } })],
      centre(r.marks),
    ]), { weights: [9, 41, 40, 10], top: true, rowHeight: 0, totalRow: scheme.total }))
  }
  if (scheme.criteria.length) {
    out.push(heading('HOW TO AWARD THE MARKS'), grid(['Criterion', 'What earns the marks', 'Marks'], scheme.criteria.map((c) => [
      [para([say(c.name, { ...small, bold: true })], { spacing: { after: 0 } })],
      [para([say(c.text, small)], { spacing: { after: 0 } })],
      centre(c.marks),
    ]), { weights: [32, 58, 10], top: true, rowHeight: 0, totalRow: scheme.rubricTotal }))
  }
  if (scheme.notes.length) out.push(heading('MARKING NOTES'), ...listed(scheme.notes, true))
  return out
}

// A table inside a cell of a fixed table is where Word and LibreOffice part
// ways, so a table in an answer is written out row by row.
function answerCell(list, size) {
  return blocks(list.flatMap((b) => (b.t === 'table'
    ? [b.headers, ...b.rows].filter((r) => r.length).map((r) => ({ t: 'p', runs: [{ text: r.filter(Boolean).join('  |  ') }] }))
    : b.t === 'p' || b.t === 'list' ? [b] : [])), 0, size)
}

export async function buildSbaTaskDocument(task, { includeAnswers = true, schoolName = '', year, stats = {} } = {}) {
  stats.missingFigures = []
  const sheet = buildSbaSheet(task, { schoolName, year })
  const foot = (value) => ({ size: 17, font: SANS, color: '444444', ...value })
  const footer = () => new Footer({
    children: [para([
      say(sheet.code, foot()),
      new TextRun({ children: ['\tPage ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], ...foot() }),
    ], { tabStops: [{ type: TabStopType.RIGHT, position: WIDTH }], spacing: { after: 0 } })],
  })
  const section = (children) => ({
    properties: {
      page: {
        size: { width: twip(210), height: twip(297) },
        margin: { top: twip(13), bottom: twip(17), left: twip(17), right: twip(17), header: twip(6), footer: twip(7) },
      },
    },
    footers: { default: footer() },
    children,
  })
  return new Document({
    creator: 'Teacher',
    title: sanitizeXmlText(task?.header?.title || 'SBA Task'),
    styles: { default: { document: { run: { font: SERIF, size: 23 } } } },
    sections: [
      section(await sheetChildren(sheet, stats)),
      ...(includeAnswers ? [section(schemeChildren(buildSbaScheme(task, { schoolName, year })))] : []),
    ],
  })
}

export async function downloadSbaTaskDocx(task, filename = 'sba-task.docx', opts = {}) {
  const stats = {}
  const doc = await buildSbaTaskDocument(task, { ...opts, stats })
  // A sheet that asks learners to study a picture it does not have is not a
  // sheet, so the file is not made at all.
  if (stats.missingFigures.length) throw new Error('A picture on this sheet could not be drawn.')
  await saveBlob(await Packer.toBlob(doc), filename)
}
