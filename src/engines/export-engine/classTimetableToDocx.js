/**
 * Export a class timetable as a Word (.docx) file in landscape — the grid
 * teachers print and pin to the classroom wall. Renders from the SAME
 * shared grid model as the on-screen preview (timetableGridModel.js):
 * both layouts, merged double periods (vertical merge in "Days across the
 * top", horizontal span in "Days down the left"), full time values and
 * wrapped subject names inside the printable margins.
 */

import { saveBlob } from '../../utils/saveBlob.js'
import { sanitizeXmlText } from '../../utils/xmlText.js'
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  PageOrientation,
  Packer,
  Paragraph,
  Table,
  TableLayoutType,
  TableCell,
  TableRow,
  TextRun,
  VerticalMergeType,
  WidthType,
} from 'docx'
import { attributionSection } from '../../utils/docxAttribution.js'
import {
  buildTimetableGridModel,
  dayRowForSlot,
  resolveDayCell,
  cellTextFor,
  subjectTintMap,
} from '../../shared/utils/timetableGridModel.js'
import {
  resolvePrintSettings,
  verticalBandLetters,
  officialTimetableTitle,
  timetableLevelLabel,
  MINISTRY_HEADER_TEXT,
} from '../../shared/utils/timetablePrintTemplates.js'
import { timetableLegend, legendLine } from '../../utils/subjectAbbreviations.js'

const CELL_BORDER = {
  top:    { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  left:   { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  right:  { style: BorderStyle.SINGLE, size: 4, color: '000000' },
}

/* A4 landscape with narrow margins, in Word's units (1440 to the inch). */
const PAGE = { width: 16838, height: 11906, margin: 720 }
const PRINTABLE = { width: PAGE.width - PAGE.margin * 2, height: PAGE.height - PAGE.margin * 2 }
const CELL_SIDE = 60

/**
 * The biggest letters, in half-points and no more than `max`, that keep a word
 * on one line of a column. `em` is how wide a letter of it is at size 1.
 */
function lettersThatFit(word, columnWidth, max, em = 0.68) {
  const points = (columnWidth - CELL_SIDE * 2) / 20 / (String(word).length * em)
  return Math.max(9, Math.min(max, Math.floor(points * 2)))
}

/**
 * Letters and rows sized to the page. The timetable goes on the classroom
 * wall, so the rows share the height that the heading, key and signatures
 * leave; a wide week gets smaller letters rather than broken words.
 */
function pageSizes(model, settings, attribution) {
  const daysDown = model.layout === 'days-as-rows'
  const columns = daysDown ? model.rows.length : model.days.length
  const bands = model.rows.filter((p) => p.kind === 'break')
  const bandRows = daysDown ? 0 : bands.length
  const rowCount = Math.max(1, daysDown ? model.days.length : model.rows.length - bandRows)
  const taken = (settings.template.id === 'government' ? 1900 : 1700) + (settings.showLegend ? 700 : 0)
    + (settings.signatures ? 1500 : 500) + (attribution ? 300 : 0) + 620 + bandRows * 420
  const rowHeight = Math.max(380, Math.min(1500, Math.floor((PRINTABLE.height - taken) / rowCount)))
  const firstColumn = Math.floor(PRINTABLE.width * (daysDown ? 0.09 : 0.14))
  const column = Math.floor((PRINTABLE.width - firstColumn) / Math.max(1, columns))
  // Codes are six letters at most. Whole names wrap between words.
  const byWidth = settings.cellText === 'abbrev'
    ? lettersThatFit('MATHS2', column, 26)
    : columns <= 6 ? 24 : columns <= 9 ? 20 : columns <= 12 ? 18 : 16
  // Two lines of words and a small one have to fit in a row.
  const base = Math.max(14, Math.min(byWidth, Math.floor(rowHeight / 20 / 3.4 * 2)))
  const longestBand = bands.reduce((w, p) => (p.label.length > w.length ? p.label : w), '')
  return {
    rowHeight,
    bandRowHeight: 420,
    base,
    small: Math.max(12, Math.round(base * 0.7)),
    time: lettersThatFit('00:00–00:00', column, 15, 0.5),
    band: daysDown ? lettersThatFit(longestBand, column, base) : base,
    columnWidths: [firstColumn, ...Array.from({ length: columns }, () => column)],
  }
}

const text = (str, opts = {}) => new TextRun({ text: sanitizeXmlText(str), size: 18, ...opts })
const centred = (runs) => new Paragraph({
  children: Array.isArray(runs) ? runs : [runs],
  alignment: AlignmentType.CENTER,
  spacing: { after: 20 },
})

function cell(content, { bold = false, italics = false, size = 18, shade, colSpan, verticalMerge, width } = {}) {
  const runs = Array.isArray(content) ? content : [text(content, { bold, italics, size })]
  return new TableCell({
    children: [centred(runs)],
    borders: CELL_BORDER,
    ...(shade ? { shading: { fill: shade } } : {}),
    ...(colSpan ? { columnSpan: colSpan } : {}),
    ...(verticalMerge ? { verticalMerge } : {}),
    ...(width ? { width: { size: width, type: WidthType.DXA } } : {}),
    verticalAlign: 'center',
  })
}

const rowHeight = (value) => ({ value, rule: HeightRule.ATLEAST })

function titleBlock(h, settings, curriculumId) {
  const gradeLabel = timetableLevelLabel({ grade: h.grade, className: h.className, curriculumId })
  const lines = []
  const official = settings.template.id === 'government'
  const centre = (runs, spacing) => new Paragraph({
    children: Array.isArray(runs) ? runs : [runs],
    alignment: AlignmentType.CENTER,
    spacing,
  })

  if (official) {
    // The Ministry format: underlined header lines, plain, no colour, and
    // the title written the official way — grade in words AND numeral.
    if (settings.ministryHeader) {
      lines.push(centre(text(MINISTRY_HEADER_TEXT, { bold: true, size: 26, underline: {} }), { after: 40 }))
    }
    if (h.school) {
      lines.push(centre(text(h.school, { bold: true, size: 24, underline: {} }), { after: 40 }))
    }
    lines.push(centre(
      text(officialTimetableTitle({ grade: h.grade, className: h.className, curriculumId }), { bold: true, size: 28, underline: {} }),
      { after: 40 },
    ))
    const meta = [h.term && `TERM ${h.term}`, h.year && String(h.year)].filter(Boolean).join('   ·   ')
    lines.push(meta
      ? centre(text(meta, { bold: true, size: 20 }), { after: 160 })
      : centre(text(' ', { size: 8 }), { after: 120 }))
    return lines
  }

  if (h.school) lines.push(centre(text(h.school, { bold: true, size: 24 }), { after: 40 }))
  lines.push(centre(text('CLASS TIMETABLE', { bold: true, size: 28 }), { after: 40 }))
  const meta = [
    h.className && String(h.className).trim(),
    gradeLabel,
    h.term && `Term ${h.term}`,
    h.year && String(h.year),
  ].filter(Boolean).join('   ·   ')
  if (meta) lines.push(centre(text(meta, { bold: true, size: 20 }), { after: 40 }))
  lines.push(h.teacherName
    ? centre(text(`Class teacher: ${h.teacherName}`, { size: 18 }), { after: 160 })
    : centre(text(' ', { size: 8 }), { after: 120 }))
  return lines
}

/** The abbreviation key printed under an abbreviated grid. */
function legendBlock(model, settings) {
  if (!settings.showLegend) return []
  const entries = timetableLegend(model)
  if (!entries.length) return []
  return [new Paragraph({
    children: [text('KEY: ', { bold: true, size: 16 }), text(legendLine(entries), { size: 16 })],
    spacing: { before: 160 },
  })]
}

function signatureBlock(h, settings) {
  if (settings.signatures) {
    // Signature lines and a clear space for the school stamp — what makes
    // this an official document rather than a printout. The rules are drawn
    // as a bordered table so Word keeps them on the page.
    const line = (label) => new TableCell({
      children: [
        new Paragraph({ children: [text(' ', { size: 18 })], spacing: { before: 320 } }),
        new Paragraph({ children: [text(label, { size: 16 })] }),
      ],
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      width: { size: 33, type: WidthType.PERCENTAGE },
    })
    const underlined = (label) => new TableCell({
      children: [
        new Paragraph({ children: [text(' ', { size: 18 })], spacing: { before: 320 } }),
        new Paragraph({ children: [text(label, { size: 16 })] }),
      ],
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      width: { size: 33, type: WidthType.PERCENTAGE },
    })
    return [
      new Paragraph({ children: [text(' ', { size: 12 })], spacing: { before: 240 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [new TableRow({
          children: [
            underlined(h.teacherName ? `Class teacher: ${h.teacherName}` : 'Class teacher'),
            underlined('Senior teacher / Head'),
            line('School stamp'),
          ],
        })],
      }),
    ]
  }
  const bits = [
    h.preparedBy && `Prepared by: ${h.preparedBy}`,
    h.approvedBy && `Approved by: ${h.approvedBy}`,
  ].filter(Boolean)
  if (!bits.length) return []
  return [new Paragraph({
    children: [text(bits.join('   ·   '), { size: 18 })],
    alignment: AlignmentType.CENTER, spacing: { before: 240 },
  })]
}

/** A cell's own-day time caption — only rendered when a day-specific school
 * structure (e.g. a half-day Friday) gives this cell's slot a different
 * clock time than the shared reference row shown in the header. */
function dayTimeCaption(model, day, slot) {
  const dayRow = dayRowForSlot(model, day, slot)
  const refRow = model.rows.find((r) => r.kind === 'lesson' && r.slot === slot)
  if (!dayRow || !refRow || (dayRow.start === refRow.start && dayRow.end === refRow.end)) return null
  return `${dayRow.start}–${dayRow.end}`
}

/** Content runs for a placed block cell. */
function blockCellOpts(model, block, span, layout, caption, settings, tints, sizes) {
  const isActivity = block.type === 'school-activity'
  const runs = [text(cellTextFor(model, block.label, settings.cellText), { bold: !isActivity, italics: isActivity, size: sizes.base })]
  if (span > 1) {
    runs.push(new TextRun({ break: 1 }))
    runs.push(text('DOUBLE PERIOD', { size: sizes.small, color: '666666' }))
  }
  if (caption) {
    runs.push(new TextRun({ break: 1 }))
    runs.push(text(caption, { size: sizes.small, color: '666666' }))
  }
  const shade = settings.colour
    ? (isActivity ? 'F6F3EA' : (tints[block.label] || '').replace('#', '').toUpperCase() || null)
    : null
  return {
    runs,
    opts: {
      ...(shade ? { shade } : {}),
      ...(span > 1 && layout === 'days-as-rows' ? { colSpan: span } : {}),
    },
  }
}

/** A day that has a non-teaching row where the other days have a lesson —
 * the assembly occupying Period 1 on Monday only. */
function dayBandCell(label, settings, sizes) {
  return cell(label, { bold: true, size: sizes.band, ...(settings.colour ? { shade: 'F1ECE0' } : {}) })
}

function timeLabelRuns(model, p, sizes) {
  const runs = []
  if (model.labelMode !== 'period') runs.push(text(`${p.start}–${p.end}`, { bold: true, size: sizes.base }))
  if (model.labelMode !== 'time') {
    if (runs.length) runs.push(new TextRun({ break: 1 }))
    runs.push(text(`Period ${p.slot}`, { size: sizes.small, color: '555555' }))
  }
  return runs
}

function daysAsColumnsRows(model, settings, tints, sizes) {
  const [timeWidth, dayWidth] = sizes.columnWidths
  const headShade = settings.colour ? 'E2E8F0' : undefined
  const bandShade = settings.colour ? 'F1ECE0' : undefined
  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      cell('TIME', { bold: true, size: sizes.base, shade: headShade, width: timeWidth }),
      ...model.days.map((d) => cell(d.toUpperCase(), { bold: true, size: sizes.base, shade: headShade, width: dayWidth })),
    ],
  })

  const bodyRows = model.rows.map((p) => {
    if (p.kind === 'break') {
      return new TableRow({
        height: rowHeight(sizes.bandRowHeight),
        children: [
          cell(`${p.start}–${p.end}`, { bold: true, size: sizes.base }),
          cell(p.label, { bold: true, size: sizes.band, shade: bandShade, colSpan: model.days.length || 1 }),
        ],
      })
    }
    return new TableRow({
      height: rowHeight(sizes.rowHeight),
      children: [
        cell(timeLabelRuns(model, p, sizes), {}),
        ...model.days.map((d) => {
          const c = resolveDayCell(model, d, p)
          if (c.state === 'covered') {
            // Word merges vertically: continuation cells carry CONTINUE.
            return cell('', { verticalMerge: VerticalMergeType.CONTINUE })
          }
          if (c.state === 'off') return cell('—', { shade: settings.colour ? 'EFECE3' : undefined })
          if (c.state === 'band') return dayBandCell(c.bandLabel, settings, sizes)
          if (!c.block) return cell('', {})
          const slot = c.row?.slot ?? p.slot
          const { runs, opts } = blockCellOpts(
            model, c.block, c.block.length, 'days-as-columns', dayTimeCaption(model, d, slot), settings, tints, sizes,
          )
          return cell(runs, {
            ...opts,
            ...(c.block.length > 1 ? { verticalMerge: VerticalMergeType.RESTART } : {}),
          })
        }),
      ],
    })
  })
  return [headerRow, ...bodyRows]
}

function daysAsRowsRows(model, settings, tints, sizes) {
  const [dayWidth, colWidth] = sizes.columnWidths
  const headShade = settings.colour ? 'E2E8F0' : undefined
  const bandShade = settings.colour ? 'F1ECE0' : undefined
  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      cell('DAY', { bold: true, shade: headShade, width: dayWidth }),
      ...model.rows.map((p) => {
        if (p.kind === 'break') {
          return cell([
            text(p.label, { bold: true, size: sizes.band }),
            new TextRun({ break: 1 }),
            text(`${p.start}–${p.end}`, { size: sizes.time, color: '555555' }),
          ], { shade: bandShade, width: colWidth })
        }
        const runs = []
        if (model.labelMode !== 'time') runs.push(text(`P${p.slot}`, { bold: true, size: 16 }))
        if (model.labelMode !== 'period') {
          if (runs.length) runs.push(new TextRun({ break: 1 }))
          runs.push(text(`${p.start}–${p.end}`, { size: sizes.time, color: '555555' }))
        }
        return cell(runs, { shade: headShade, width: colWidth })
      }),
    ],
  })

  // BREAK spelled one letter per day-row down its own column.
  const bandLetters = new Map()
  if (settings.spellBands) {
    for (const p of model.rows) {
      if (p.kind === 'break') bandLetters.set(p.id, verticalBandLetters(p.label, model.days.length))
    }
  }

  const bodyRows = model.days.map((day, dayIndex) => new TableRow({
    height: rowHeight(sizes.rowHeight),
    children: [
      cell(day.toUpperCase(), { bold: true, size: lettersThatFit(day, dayWidth, 18) }),
      ...model.rows.map((p) => {
        if (p.kind === 'break') {
          const letters = bandLetters.get(p.id)
          if (letters) return cell(letters[dayIndex] || '', { bold: true, size: sizes.base + 6, shade: bandShade })
          return cell(p.label, { bold: true, size: sizes.band, shade: bandShade })
        }
        const c = resolveDayCell(model, day, p)
        if (c.state === 'covered') return null // consumed by the colSpan
        if (c.state === 'off') return cell('—', { shade: settings.colour ? 'EFECE3' : undefined })
        if (c.state === 'band') return dayBandCell(c.bandLabel, settings, sizes)
        if (!c.block) return cell('', {})
        const slot = c.row?.slot ?? p.slot
        const { runs, opts } = blockCellOpts(
          model, c.block, c.block.length, 'days-as-rows', dayTimeCaption(model, day, slot), settings, tints, sizes,
        )
        return cell(runs, opts)
      }).filter(Boolean),
    ],
  }))
  return [headerRow, ...bodyRows]
}

export function buildClassTimetableDocument(timetable, opts = {}) {
  const model = buildTimetableGridModel(timetable)
  const settings = resolvePrintSettings(model, opts)
  // `opts.layout` is the explicit caller override (the library view's own
  // toggle); otherwise the print template + preference decide.
  model.layout = opts.layout || settings.layout
  const h = model?.header || {}
  const tints = settings.colour ? subjectTintMap(model) : {}

  const sizes = pageSizes(model, settings, opts.attribution)
  const rows = model.layout === 'days-as-rows'
    ? daysAsRowsRows(model, settings, tints, sizes)
    : daysAsColumnsRows(model, settings, tints, sizes)
  const table = new Table({
    width: { size: sizes.columnWidths.reduce((a, w) => a + w, 0), type: WidthType.DXA },
    // Fixed, so a long name cannot take its neighbours' room.
    layout: TableLayoutType.FIXED,
    columnWidths: sizes.columnWidths,
    margins: { left: CELL_SIDE, right: CELL_SIDE },
    rows,
  })

  return new Document({
    creator: 'zedexams.com',
    title: sanitizeXmlText(`Class Timetable — ${h.className || h.grade || ''}`.trim()),
    description: 'Generated by ZedExams Teacher Tools',
    styles: { default: { document: { run: { font: 'Calibri', size: 20 } } } },
    sections: [{
      ...attributionSection(opts),
      properties: {
        page: {
          size: { orientation: PageOrientation.LANDSCAPE },
          margin: { top: PAGE.margin, right: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin },
        },
      },
      children: [
        ...titleBlock(h, settings, model.curriculumId),
        table,
        ...legendBlock(model, settings),
        ...signatureBlock(h, settings),
      ],
    }],
  })
}

export async function downloadClassTimetableDocx(timetable, filename = 'class-timetable.docx', opts = {}) {
  const doc = buildClassTimetableDocument(timetable, opts)
  const blob = await Packer.toBlob(doc)
  await saveBlob(blob, filename)
}
