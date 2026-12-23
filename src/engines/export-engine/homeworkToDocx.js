/**
 * Export Homework as a Word document. Mirrors fullLessonToDocx.js so the
 * look is consistent across the studios. One document: pupil questions, a
 * parent note, then a teacher answer key.
 */

import { saveBlob } from '../../utils/saveBlob.js'
import { markupFieldToDocx } from '../../utils/toolNotationDocx.js'
import { sanitizeXmlText } from '../../utils/xmlText.js'
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import { attributionSection } from '../../utils/docxAttribution.js'

const CELL_BORDER = {
  top:    { style: BorderStyle.SINGLE, size: 4, color: '888888' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '888888' },
  left:   { style: BorderStyle.SINGLE, size: 4, color: '888888' },
  right:  { style: BorderStyle.SINGLE, size: 4, color: '888888' },
}

function text(str, opts = {}) {
  return new TextRun({ text: sanitizeXmlText(str), ...opts })
}
function para(runs, opts = {}) {
  return new Paragraph({
    children: Array.isArray(runs) ? runs : [runs],
    spacing: { after: 80 }, ...opts,
  })
}
function h1(str) {
  return new Paragraph({
    children: [text(str, { bold: true, size: 32 })],
    heading: HeadingLevel.HEADING_1,
    alignment: AlignmentType.CENTER, spacing: { after: 200 },
  })
}
function h2(str) {
  return new Paragraph({
    children: [text(str, { bold: true, size: 24 })],
    heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 },
  })
}
function bodyPara(str) {
  return new Paragraph({
    children: [text(str, { size: 20 })], spacing: { after: 60 },
  })
}
function cell(content, { width, shading } = {}) {
  return new TableCell({
    children: Array.isArray(content) ? content : [content],
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    borders: CELL_BORDER,
    ...(shading ? { shading: { fill: shading } } : {}),
  })
}
function metadataTable(header) {
  const rows = [
    ['Topic', header.topic],
    ['Sub-topic', header.subtopic],
    ['Grade', header.grade],
    ['Subject', header.subject],
    ['Term', header.term ? `Term ${header.term}` : ''],
    ['Time', header.estimatedMinutes ? `${header.estimatedMinutes} min` : ''],
  ].filter(([, v]) => v)
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(([k, v]) => new TableRow({
      children: [
        cell(para(text(k, { bold: true, size: 18 })), { width: 30, shading: 'F3F4F6' }),
        cell(para(text(String(v), { size: 18 })), { width: 70 }),
      ],
    })),
  })
}

export function buildHomeworkDocument(hw, opts = {}) {
  const children = []
  const header = hw.header || {}
  children.push(h1(header.title || 'Homework'))
  children.push(metadataTable(header))
  children.push(para(text(' ', { size: 14 })))

  if (hw.instructions) {
    children.push(para(text(hw.instructions, { italics: true, size: 20 })))
  }

  children.push(h2('Questions'))
  ;(hw.questions || []).forEach((q, i) => {
    {
      // A prompt may carry notation markup; plain prompts keep the old path.
      const prompt = markupFieldToDocx(q.prompt, { size: 20 })
      children.push(new Paragraph({
        children: [
          new TextRun({ text: `${q.number || i + 1}. `, size: 20 }),
          ...prompt.runs,
        ],
        indent: { left: 360 }, spacing: { after: 60 },
      }))
      children.push(...prompt.extraParagraphs)
    }
  })

  if (hw.parentNote) {
    children.push(h2('Note for Parent / Guardian'))
    children.push(bodyPara(hw.parentNote))
  }

  // The teacher answer key is omitted for the pupil sheet (includeAnswers:
  // false) so a take-home copy doesn't ship the answers. Defaults to true so
  // existing callers keep the full document.
  if (opts.includeAnswers !== false) {
    children.push(h2('Answer Key (teacher)'))
    ;(hw.questions || []).forEach((q, i) => {
      const hwAnswer = markupFieldToDocx(q.answer || '—', { size: 20 })
      children.push(new Paragraph({
        children: [
          text(`${q.number || i + 1}. `, { bold: true, size: 20 }),
          ...hwAnswer.runs,
        ],
        spacing: { after: q.workingNotes ? 20 : 60 },
      }))
      // A [[vmath]] or multi-line answer lives in extraParagraphs.
      children.push(...hwAnswer.extraParagraphs)
      if (q.workingNotes) {
        const notes = markupFieldToDocx(q.workingNotes, { italics: true, size: 18 })
        // Notes that are only a column sum have no first line — no blank row.
        if (notes.runs.length) {
          children.push(new Paragraph({
            children: notes.runs,
            indent: { left: 360 }, spacing: { after: 60 },
          }))
        }
        children.push(...notes.extraParagraphs)
      }
    })
    if (hw.answerKey?.markingNotes) {
      children.push(bodyPara(hw.answerKey.markingNotes))
    }
  }

  return new Document({
    creator: 'zedexams.com',
    title: sanitizeXmlText(header.title || 'Homework'),
    description: 'Generated by ZedExams Teacher Tools',
    styles: { default: { document: { run: { font: 'Calibri', size: 20 } } } },
    sections: [{ ...attributionSection(opts), children }],
  })
}

export async function downloadHomeworkDocx(hw, filename = 'homework.docx', opts = {}) {
  const doc = buildHomeworkDocument(hw, opts)
  const blob = await Packer.toBlob(doc)
  await saveBlob(blob, filename)
}
