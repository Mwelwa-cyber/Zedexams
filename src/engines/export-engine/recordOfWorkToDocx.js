/**
 * Export a record of work as a Word (.docx) file in landscape: the
 * official weekly log grid (WEEK | WEEK ENDING | TOPIC | SUB-TOPIC |
 * WORK DONE | REMARKS) with the school / teacher fill-in header and the
 * teacher + checked-by signature block — mirroring
 * src/components/teacher/views/RecordOfWorkView.jsx.
 */

import { saveBlob } from '../../utils/saveBlob.js'
import { sanitizeXmlText } from '../../utils/xmlText.js'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import { printedRemark, printedWorkDone } from '../../shared/utils/recordOfWork.js'
import { paperLevelHeading } from '../../utils/paperMetadata.js'
import { attributionSection, attributionFooterParagraph } from '../../utils/docxAttribution.js'
import { columnTwips, CONTENT_WIDTH } from './schemeOfWorkToDocx.js'
import { BULLET_REF, BULLET_NUMBERING } from '../../utils/docxBullets.js'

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

// An empty cell prints `empty`: a dash for a week that was logged, nothing for
// one still to be filled in by hand.
function bulletParas(items = [], empty = '—') {
  if (!items.length) return [para(text(empty))]
  return items.map((line) => new Paragraph({
    children: [text(line)],
    numbering: { reference: BULLET_REF, level: 0 },
    spacing: { after: 30 },
  }))
}

function headCell(label, width) {
  return new TableCell({
    children: [para(text(label, { bold: true }), { alignment: AlignmentType.CENTER })],
    width: { size: width, type: WidthType.DXA },
    borders: CELL_BORDER,
  })
}

function cell(content, width, { bold = false, center = false, bullets = false, empty } = {}) {
  const children = bullets
    ? bulletParas(content, empty)
    : [para(text(content, { bold }), center ? { alignment: AlignmentType.CENTER } : {})]
  return new TableCell({ children, width: { size: width, type: WidthType.DXA }, borders: CELL_BORDER })
}

const COLUMNS = [
  ['WEEK', 6], ['WEEK ENDING', 10], ['TOPIC', 16], ['SUB-TOPIC', 16], ['WORK DONE', 32], ['REMARKS', 20],
]

export function buildRecordOfWorkDocument(record, opts = {}) {
  const h = record.header || {}
  const weeks = record.weeks || []
  const subject = String(h.subject || '').toUpperCase()

  const widths = columnTwips(COLUMNS.map(([, width]) => ({ width })))
  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      ...COLUMNS.map(([label], i) => headCell(label, widths[i])),
    ],
  })

  const weekRows = weeks.map((w) => new TableRow({
    // A week's row is never cut across a page break — a multi-page term moves
    // the whole week to the next page (the header row repeats via tableHeader).
    cantSplit: true,
    children: [
      cell(w.week, widths[0], { bold: true, center: true }),
      cell(w.weekEnding || '', widths[1]),
      cell(w.topic, widths[2], { bold: true }),
      cell(w.subtopic, widths[3]),
      cell(printedWorkDone(w), widths[4], { bullets: true, empty: w.coverage ? '—' : '' }),
      cell(printedRemark(w), widths[5]),
    ],
  }))

  // Footer: "Page X of Y" so a multi-page record photocopies/collates safely.
  // Free-plan exports keep the attribution line in the same footer (the
  // watermark header still comes from attributionSection); statutory content
  // is untouched — this is page furniture only.
  const grey = { size: 14, color: '888888' }
  const footer = new Footer({
    children: [
      ...(opts?.attribution ? [attributionFooterParagraph()] : []),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: 'Page ', ...grey }),
          new TextRun({ children: [PageNumber.CURRENT], ...grey }),
          new TextRun({ text: ' of ', ...grey }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], ...grey }),
        ],
      }),
    ],
  })

  const attr = attributionSection(opts) // watermark header (free plan) or {}
  return new Document({
    numbering: BULLET_NUMBERING,
    sections: [{
      ...(attr.headers ? { headers: attr.headers } : {}),
      footers: { default: footer },
      properties: {
        // Landscape — matches the scheme + forecast family and gives the
        // WORK DONE column the room a term's log actually needs.
        page: {
          size: { orientation: PageOrientation.LANDSCAPE },
          // 12mm margins (Word's 25mm default wastes a quarter of the grid's width).
          margin: { top: 680, bottom: 680, left: 680, right: 680 },
        },
      },
      children: [
        new Paragraph({
          children: [text(`${paperLevelHeading(h.grade)} ${subject} RECORD OF WORK`.trim(), { bold: true, size: 28 })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
        }),
        new Paragraph({
          children: [text(`TERM ${h.term ?? ''} · YEAR: ${h.year ?? ''}`, { bold: true, size: 22 })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
        }),
        para([
          text('NAME OF SCHOOL: ', { bold: true }), text(h.school || '____________________'),
          text('    TEACHER’S NAME: ', { bold: true }), text(h.teacherName || '____________________'),
        ], { spacing: { after: 160 } }),
        new Table({
          width: { size: CONTENT_WIDTH, type: WidthType.DXA },
          columnWidths: widths,
          layout: TableLayoutType.FIXED,
          rows: [headerRow, ...weekRows],
        }),
        para([
          text('TEACHER’S SIGNATURE: ', { bold: true }), text('______________________'),
          text('    DATE: ', { bold: true }), text('____________'),
        ], { spacing: { before: 240, after: 80 } }),
        para([
          text('CHECKED BY (H.O.D / HEAD TEACHER): ', { bold: true }), text('______________________'),
          text('    DATE: ', { bold: true }), text('____________'),
        ]),
      ],
    }],
  })
}

export async function downloadRecordOfWorkDocx(record, filename = 'record-of-work.docx', opts = {}) {
  const doc = buildRecordOfWorkDocument(record, opts)
  const blob = await Packer.toBlob(doc)
  await saveBlob(blob, filename)
}
