/**
 * Export a scheme of work as a Word (.docx) file in landscape orientation
 * with a bordered weekly-plan table — the format Zambian head teachers
 * expect.
 *
 * Two builders: the official CDC 9-column grid (v2 generator + sample
 * shape) and the legacy v1 layout (outcomes/materials/assessment) so
 * schemes already saved in teachers' libraries keep exporting.
 */

import { saveBlob } from '../../utils/saveBlob.js'
import { sanitizeXmlText } from '../../utils/xmlText.js'
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx'
import { attributionSection } from '../../utils/docxAttribution.js'
import { isOfficialScheme } from '../../shared/utils/weeklyForecast.js'
import { schemePrintColumns, schemeHeadings, cleanCellText, cleanCellList } from '../../shared/utils/schemeFormat.js'

const CELL_BORDER = {
  top:    { style: BorderStyle.SINGLE, size: 4, color: '888888' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '888888' },
  left:   { style: BorderStyle.SINGLE, size: 4, color: '888888' },
  right:  { style: BorderStyle.SINGLE, size: 4, color: '888888' },
}

/* ── Page geometry ───────────────────────────────────────────────────────
 * A4 landscape, in twips (1/20 pt). Word's default 25mm margins left only
 * 247mm for a nine-column grid, so narrow columns broke words mid-way
 * ("WEE/K", "denominations") and the table looked small on the sheet. 12mm
 * margins give the grid 273mm — the full printable width. The table is laid
 * out FIXED with explicit column widths so Word, Google Docs, LibreOffice and
 * Word mobile all draw the same columns instead of auto-fitting their own. */
const PAGE_W = 16838
const PAGE_H = 11906
const MARGIN = 680 // ≈ 12mm
export const CONTENT_WIDTH = PAGE_W - MARGIN * 2

const PAGE_PROPS = {
  page: {
    // docx swaps width/height itself for LANDSCAPE, so hand it the PORTRAIT
    // A4 size (short edge first). Passing 16838×11906 here produced a
    // portrait-shaped page flagged "landscape".
    size: { width: PAGE_H, height: PAGE_W, orientation: PageOrientation.LANDSCAPE },
    margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
  },
}

/** Percent column spec → twip widths that sum EXACTLY to `total`. */
export function columnTwips(columns, total = CONTENT_WIDTH) {
  const pctSum = columns.reduce((n, c) => n + c.width, 0) || 1
  const widths = columns.map((c) => Math.floor((c.width / pctSum) * total))
  widths[widths.length - 1] += total - widths.reduce((n, w) => n + w, 0)
  return widths
}

// Bullets are a custom list with a real "•" in the body font. docx's built-in
// `bullet` uses the Symbol font, which Word mobile / Google Docs / LibreOffice
// without it draw as an empty box ("▯") in every cell.
const BULLET_REF = 'sow-bullets'
const NUMBERING = {
  config: [{
    reference: BULLET_REF,
    levels: [{
      level: 0,
      format: LevelFormat.BULLET,
      text: '•',
      alignment: AlignmentType.LEFT,
      style: {
        paragraph: { indent: { left: 200, hanging: 200 } },
        run: { font: 'Times New Roman' },
      },
    }],
  }],
}
const CELL_MARGINS = { top: 50, bottom: 50, left: 80, right: 80 }

function text(str, opts = {}) {
  return new TextRun({ text: sanitizeXmlText(str), ...opts })
}

function para(runs, opts = {}) {
  return new Paragraph({
    children: Array.isArray(runs) ? runs : [runs],
    spacing: { after: 60 },
    ...opts,
  })
}

function bulletLines(items = []) {
  if (!items?.length) return [para(text('—', { size: 18, italics: true, color: '9ca3af' }))]
  return items.map((line) =>
    new Paragraph({
      children: [text(line, { size: 18 })],
      numbering: { reference: BULLET_REF, level: 0 },
      spacing: { after: 40 },
    }),
  )
}

function h1(str) {
  return new Paragraph({
    children: [text(str, { bold: true, size: 32 })],
    heading: HeadingLevel.HEADING_1,
    alignment: AlignmentType.CENTER,
    spacing: { after: 200 },
  })
}

function headerLabel(txt, widthPct) {
  return new TableCell({
    children: [para(text(txt, { bold: true, size: 18 }))],
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDER,
    shading: { fill: 'e2e8f0' },
  })
}

function cell(content, widthPct) {
  // Accepts an array of Paragraphs, a single Paragraph, or a plain string. A
  // single Paragraph used to print as "[object Object]".
  const paras = Array.isArray(content) ? content
    : content instanceof Paragraph ? [content]
    : [para(text(content, { size: 18 }))]
  return new TableCell({
    children: paras,
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDER,
  })
}

function metadataTable(header) {
  const rows = [
    ['School', header.school],
    ['Teacher', header.teacherName],
    ['Class', header.class],
    ['Subject', header.subject],
    ['Term', String(header.term)],
    ['Number of Weeks', String(header.numberOfWeeks)],
    ['Academic Year', header.academicYear],
    ['Medium', header.mediumOfInstruction],
  ].filter(([, v]) => v)

  return new Table({
    width: { size: 60, type: WidthType.PERCENTAGE },
    rows: rows.map(([k, v]) => new TableRow({
      children: [
        new TableCell({
          children: [para(text(k, { bold: true, size: 18 }))],
          width: { size: 35, type: WidthType.PERCENTAGE },
          borders: CELL_BORDER,
          shading: { fill: 'f3f4f6' },
        }),
        new TableCell({
          children: [para(text(String(v), { size: 18 }))],
          width: { size: 65, type: WidthType.PERCENTAGE },
          borders: CELL_BORDER,
        }),
      ],
    })),
  })
}

function schemeTable(weeks) {
  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      headerLabel('Week', 6),
      headerLabel('Topic & Sub-topics', 22),
      headerLabel('Specific Outcomes', 22),
      headerLabel('Teaching/Learning Activities', 20),
      headerLabel('Materials', 15),
      headerLabel('Assessment', 15),
    ],
  })

  const weekRows = weeks.map((w) => {
    const topicCell = [
      para(text(w.topic, { bold: true, size: 18 })),
      ...bulletLines(w.subtopics),
    ]
    if (w.references) {
      topicCell.push(
        para(text(w.references, { size: 16, italics: true, color: '6b7280' })),
      )
    }

    const outcomesCell = [
      ...bulletLines(w.specificOutcomes),
    ]
    if (w.keyCompetencies?.length) {
      outcomesCell.push(
        para([
          text('Competencies: ', { bold: true, size: 14, color: '6b7280' }),
          text(w.keyCompetencies.join(' · '), { size: 14, color: '6b7280' }),
        ]),
      )
    }
    if (w.values?.length) {
      outcomesCell.push(
        para([
          text('Values: ', { bold: true, size: 14, color: '6b7280' }),
          text(w.values.join(' · '), { size: 14, color: '6b7280' }),
        ]),
      )
    }

    return new TableRow({
      children: [
        cell(para(text(String(w.weekNumber), { bold: true, size: 18 })), 6),
        cell(topicCell, 22),
        cell(outcomesCell, 22),
        cell(bulletLines(w.teachingLearningActivities), 20),
        cell(bulletLines(w.materials), 15),
        cell(para(text(w.assessment || '—', { size: 18 })), 15),
      ],
    })
  })

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...weekRows],
  })
}

/* ── Official 9-column CDC format ──────────────────────────────────── */

const BLACK_BORDER = {
  top:    { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  left:   { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  right:  { style: BorderStyle.SINGLE, size: 4, color: '000000' },
}

function officialBullets(items = []) {
  const list = cleanCellList(items)
  if (!list.length) return [para(text('—', { size: 18 }))]
  return list.map((line) => new Paragraph({
    children: [text(line, { size: 18 })],
    numbering: { reference: BULLET_REF, level: 0 },
    spacing: { after: 30 },
  }))
}

function officialHeadCell(label, twips, span = {}) {
  return new TableCell({
    ...span,
    children: [para(text(label, { bold: true, size: 16 }), { alignment: AlignmentType.CENTER })],
    width: { size: twips, type: WidthType.DXA },
    margins: CELL_MARGINS,
    borders: BLACK_BORDER,
    shading: { fill: 'E8EDF2' },
  })
}

function officialCell(content, twips, { bold = false, center = false, bullets = false, size = 18 } = {}) {
  const children = bullets
    ? officialBullets(content)
    : [para(text(content == null || content === '' ? '—' : content, { bold, size }), center ? { alignment: AlignmentType.CENTER } : {})]
  return new TableCell({
    children,
    width: { size: twips, type: WidthType.DXA },
    margins: CELL_MARGINS,
    borders: BLACK_BORDER,
  })
}

export function buildOfficialSchemeOfWorkDocument(scheme, opts = {}) {
  const h = scheme.header || {}
  const subject = String(h.subject || '').toUpperCase()
  const gradeLabel = String(h.grade || '').replace(/^G/i, '')

  // CBC (9-column) vs OBC (10-column) share one column spec with the on-screen
  // view + PDF export, so the printed page never diverges between formats.
  const columns = schemePrintColumns(scheme)

  const widths = columnTwips(columns)

  // Header repeats on every page; neither it nor a week may split across a
  // page break (a row taller than a page still flows — Word has no choice).
  const widthOf = (cols) => cols.reduce((n, col) => n + widths[columns.indexOf(col)], 0)
  const { top, sub } = schemeHeadings(columns)
  const headSpan = (head) => {
    if (head.group) return { columnSpan: head.columns.length }
    return sub.length ? { rowSpan: 2, verticalAlign: VerticalAlign.CENTER } : {}
  }
  const headerRows = [
    top.map((head) => officialHeadCell(head.label, widthOf(head.columns), headSpan(head))),
    sub.map((col) => officialHeadCell(col.label, widthOf([col]))),
  ].filter((cells) => cells.length)
    .map((children) => new TableRow({ tableHeader: true, cantSplit: true, children }))

  const officialCellFor = (w, col, i) => {
    const tw = widths[i]
    if (col.type === 'week') return officialCell(String(w.week ?? ''), tw, { bold: true, center: true })
    if (col.key === 'topic') return officialCell(cleanCellText(w.topic) || '—', tw, { bold: true })
    if (col.type === 'list') return officialCell(w[col.key], tw, { bullets: true })
    return officialCell(cleanCellText(w[col.key]) || '—', tw, col.key === 'references' ? { size: 16 } : {})
  }

  const weekRows = (scheme.weeks || []).map((w) => new TableRow({
    cantSplit: true,
    children: columns.map((col, i) => officialCellFor(w, col, i)),
  }))

  const children = [
    new Paragraph({
      children: [text(`${subject} SCHEMES OF WORK`, { bold: true, size: 28 })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
    }),
    new Paragraph({
      children: [text(
        `GRADE: ${gradeLabel} · TERM ${h.term ?? ''} ${h.year ?? ''}` +
        (h.periodsPerWeek ? ` · PERIODS PER WEEK: ${h.periodsPerWeek}` : ''),
        { bold: true, size: 22 },
      )],
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
    }),
  ]
  if (h.school || h.teacherName) {
    children.push(para([
      text('NAME OF SCHOOL: ', { bold: true }), text(h.school || '____________________'),
      text('    TEACHER’S NAME: ', { bold: true }), text(h.teacherName || '____________________'),
    ], { spacing: { before: 60, after: 160 } }))
  }
  children.push(new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    rows: [...headerRows, ...weekRows],
  }))

  return new Document({
    creator: 'zedexams.com',
    title: sanitizeXmlText(`Scheme of Work — ${h.subject || ''} Term ${h.term || ''}`),
    description: 'Generated by ZedExams Teacher Tools',
    styles: {
      // Times New Roman across the official grid — the standard for a printed
      // Zambian scheme of work, and consistent with the on-screen + PDF views.
      default: {
        document: { run: { font: 'Times New Roman', size: 20 } },
      },
    },
    numbering: NUMBERING,
    sections: [{
      ...attributionSection(opts),
      // Landscape — nine columns never fit portrait A4.
      properties: PAGE_PROPS,
      children,
    }],
  })
}

/* ── Legacy v1 format ──────────────────────────────────────────────── */

export function buildSchemeOfWorkDocument(scheme, opts = {}) {
  const children = []

  children.push(h1('SCHEME OF WORK'))
  children.push(metadataTable(scheme.header || {}))
  children.push(para(text(' ', { size: 14 })))

  if (scheme.overview?.termTheme) {
    children.push(new Paragraph({
      children: [text('Term Theme: ', { bold: true, size: 20 }), text(scheme.overview.termTheme, { size: 20 })],
      spacing: { before: 120, after: 80 },
    }))
  }
  if (scheme.overview?.overallCompetencies?.length) {
    children.push(para([
      text('Overall Key Competencies: ', { bold: true, size: 18 }),
      text(scheme.overview.overallCompetencies.join(' · '), { size: 18 }),
    ]))
  }
  if (scheme.overview?.overallValues?.length) {
    children.push(para([
      text('Overall Values: ', { bold: true, size: 18 }),
      text(scheme.overview.overallValues.join(' · '), { size: 18 }),
    ]))
  }

  children.push(para(text(' ', { size: 14 })))
  children.push(schemeTable(scheme.weeks || []))

  return new Document({
    creator: 'zedexams.com',
    title: sanitizeXmlText(`Scheme of Work — ${scheme.header?.subject || ''} Term ${scheme.header?.term || ''}`),
    description: 'Generated by ZedExams Teacher Tools',
    styles: {
      default: {
        document: { run: { font: 'Calibri', size: 20 } },
      },
    },
    numbering: NUMBERING,
    sections: [{
      ...attributionSection(opts),
      // Landscape — schemes of work are always wide in CDC format.
      properties: PAGE_PROPS,
      children,
    }],
  })
}

export async function downloadSchemeOfWorkDocx(scheme, filename = 'scheme-of-work.docx', opts = {}) {
  const doc = isOfficialScheme(scheme)
    ? buildOfficialSchemeOfWorkDocument(scheme, opts)
    : buildSchemeOfWorkDocument(scheme, opts)
  const blob = await Packer.toBlob(doc)
  await saveBlob(blob, filename)
}
