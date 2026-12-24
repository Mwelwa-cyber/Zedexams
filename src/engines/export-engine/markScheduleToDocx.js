/**
 * Export a mark schedule as a Word (.docx) file: page 1 is the official
 * schedule grid (raw marks or percentages), page 2 the Report Comments
 * Sheet — mirroring src/components/teacher/views/MarkScheduleView.jsx.
 */

import { saveBlob } from '../../utils/saveBlob.js'
import { sanitizeXmlText } from '../../utils/xmlText.js'
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextDirection,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx'
import { attributionSection } from '../../utils/docxAttribution.js'
import {
  NO_MARK, averagePercent, commentToPrint, hasAnyMark, hasMark, noMarkNote, percentFor, scheduleHeading,
} from '../../shared/utils/markSchedule.js'

// Solid black grid — the schedule is a formal school record.
const CELL_BORDER = {
  top:    { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  left:   { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  right:  { style: BorderStyle.SINGLE, size: 4, color: '000000' },
}

const text = (str, opts = {}) => new TextRun({ text: sanitizeXmlText(str), size: 18, ...opts })
const para = (runs, opts = {}) => new Paragraph({
  children: Array.isArray(runs) ? runs : [runs],
  spacing: { after: 40 },
  ...opts,
})

function headCell(label, widthPct, { upright = false } = {}) {
  return new TableCell({
    ...(upright ? { textDirection: TextDirection.BOTTOM_TO_TOP_LEFT_TO_RIGHT, verticalAlign: VerticalAlign.CENTER } : {}),
    children: [para(text(label, { bold: true }), { alignment: AlignmentType.CENTER })],
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDER,
  })
}

function cell(value, { bold = false, center = false, widthPct } = {}) {
  return new TableCell({
    children: [para(text(value, { bold }), center ? { alignment: AlignmentType.CENTER } : {})],
    ...(widthPct ? { width: { size: widthPct, type: WidthType.PERCENTAGE } } : {}),
    borders: CELL_BORDER,
  })
}

function titleBlock(lines) {
  return lines.map(([str, size], i) => new Paragraph({
    children: [text(str, { bold: true, size })],
    alignment: AlignmentType.CENTER,
    spacing: { after: i === lines.length - 1 ? 200 : 60 },
  }))
}

// The A4 landscape page less its margins and each cell's own (points), and how
// wide one bold capital is in the headings.
const GRID_WIDTH_PT = 698
const CELL_PADDING_PT = 11
const CAPITAL_PT = 6.6

const longestOf = (parts) => Math.max(0, ...parts.map((s) => s.length))

/**
 * Subject names are turned to read upwards when a word is wider than its
 * column, as on a printed schedule with many subjects. Word would otherwise
 * break MATHEMATICS in the middle.
 */
function headingsUpright(labels, widthPct) {
  const room = (GRID_WIDTH_PT * widthPct) / 100 - CELL_PADDING_PT
  return longestOf(labels.flatMap((l) => String(l || '').split(/\s+/))) * CAPITAL_PT > room
}

function scheduleTable(schedule, mode) {
  const subjects = schedule.subjects || []
  const pupils = schedule.pupils || []
  const isPercent = mode === 'percent'
  const maxTotal = subjects.reduce((sum, s) => sum + (s.max || 0), 0)
  const nameW = 22
  const snW = 5
  const posW = 8
  const totalW = 9
  const subjW = Math.max(6, Math.floor((100 - nameW - snW - posW - totalW) / (subjects.length || 1)))

  const labels = subjects.map((s) => (isPercent ? `${s.label} %` : s.label))
  const upright = headingsUpright(labels, subjW)

  const headerRow = new TableRow({
    tableHeader: true,
    ...(upright ? { height: { value: Math.min(20 * (longestOf(labels) * CAPITAL_PT + 14), 2600), rule: HeightRule.ATLEAST } } : {}),
    children: [
      headCell('SN', snW),
      headCell("PUPIL'S NAME", nameW),
      ...labels.map((label) => headCell(label, subjW, { upright })),
      headCell(isPercent ? 'AVERAGE %' : 'TOTAL', totalW),
      headCell('POSITION', posW),
    ],
  })

  const outOfRow = new TableRow({
    children: [
      cell(''),
      cell('Out of', { center: false }),
      ...subjects.map((s) => cell(isPercent ? 100 : s.max, { center: true })),
      cell(isPercent ? 100 : maxTotal, { bold: true, center: true }),
      cell(''),
    ],
  })

  const pupilRows = pupils.map((p) => {
    // Asked of the marks, not of a saved total: a schedule saved before this
    // rule holds a total of 0 and a last place for a learner who was absent.
    const marked = hasAnyMark(p.marks, subjects)
    const total = isPercent ? averagePercent(p.marks, subjects) : p.total
    return new TableRow({
      children: [
        cell(p.sn, { center: true }),
        cell(p.name, { bold: true }),
        ...subjects.map((s) => {
          const mark = p.marks?.[s.key]
          return cell(!hasMark(mark) ? '' : isPercent ? percentFor(mark, s.max) : mark, { center: true })
        }),
        cell(marked ? total : NO_MARK, { bold: true, center: true }),
        cell(marked ? p.position : NO_MARK, { bold: true, center: true }),
      ],
    })
  })

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, outOfRow, ...pupilRows],
  })
}

function commentsTable(schedule) {
  const pupils = schedule.pupils || []
  const subjects = schedule.subjects || []
  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      headCell('SN', 5),
      headCell("PUPIL'S NAME", 24),
      headCell('POSITION', 10),
      headCell('SUGGESTED COMMENT', 61),
    ],
  })
  const rows = pupils.map((p) => new TableRow({
    children: [
      cell(p.sn, { center: true }),
      cell(p.name, { bold: true }),
      cell(hasAnyMark(p.marks, subjects) ? p.position : NO_MARK, { bold: true, center: true }),
      cell(commentToPrint(p, subjects)),
    ],
  }))
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...rows] })
}

export function buildMarkScheduleDocument(schedule, { mode = 'marks', attribution = false } = {}) {
  const h = schedule.header || {}
  const heading = scheduleHeading(h)
  const note = noMarkNote(schedule.pupils, schedule.subjects)
  const noteLine = note ? [para(text(note), { spacing: { before: 120 } })] : []

  return new Document({
    sections: [
      {
        ...attributionSection({ attribution }),
        properties: {
          // Landscape: with five-plus subject columns the grid is wide,
          // exactly like the printed schedules schools keep.
          page: { size: { orientation: PageOrientation.LANDSCAPE } },
        },
        children: [
          ...titleBlock([[h.school || '', 28], [heading, 24]]),
          scheduleTable(schedule, mode),
          ...noteLine,
        ],
      },
      {
        ...attributionSection({ attribution }),
        properties: {
          page: { size: { orientation: PageOrientation.LANDSCAPE } },
        },
        children: [
          ...titleBlock([[h.school || '', 28], ['REPORT COMMENTS SHEET', 24]]),
          commentsTable(schedule),
          ...noteLine,
        ],
      },
    ],
  })
}

export async function downloadMarkScheduleDocx(schedule, filename = 'mark-schedule.docx', opts = {}) {
  const doc = buildMarkScheduleDocument(schedule, opts)
  const blob = await Packer.toBlob(doc)
  await saveBlob(blob, filename)
}
