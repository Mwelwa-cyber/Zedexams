/**
 * teacherScriptDocx — the Teacher's script as a Word document.
 *
 * Two parts: the read-aloud script (every item, in order, with what to say and
 * how it is answered) and a class checklist for the oral items. The content is
 * decided by teacherScriptCore; this file only lays it out.
 */

import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, AlignmentType, BorderStyle,
} from 'docx'
import { saveBlob } from './saveBlob.js'
import { sanitizeXmlText } from './xmlText.js'
import { readLayoutPreferences } from './assessmentDocument.js'
import { resolvePaperLayout } from '../config/paperLayoutTokens.js'
import { buildTeacherScript, DEFAULT_CHECKLIST_ROWS } from './teacherScriptCore.js'

function run(text, opts = {}) {
  return new TextRun({ text: sanitizeXmlText(String(text ?? '')), ...opts })
}

function para(children, opts = {}) {
  return new Paragraph({ children: Array.isArray(children) ? children : [children], spacing: { after: 120 }, ...opts })
}

const LINE = { style: BorderStyle.SINGLE, size: 4, color: '888888' }
const CELL_BORDERS = { top: LINE, bottom: LINE, left: LINE, right: LINE }

function cell(text, { bold = false, width } = {}) {
  return new TableCell({
    borders: CELL_BORDERS,
    ...(width ? { width: { size: width, type: WidthType.PERCENTAGE } } : {}),
    children: [para(run(text, { bold, size: 20 }), { spacing: { after: 0 } })],
  })
}

export function buildTeacherScriptDocument(assessment = {}, questions = []) {
  const script = buildTeacherScript(questions)
  const font = resolvePaperLayout(readLayoutPreferences(assessment)).typography.bodyFontWord
  const children = []

  children.push(para(run(String(assessment.schoolName || '').toUpperCase(), { bold: true, size: 28 }), { alignment: AlignmentType.CENTER }))
  children.push(para(run(assessment.title || 'Assessment', { bold: true, size: 24 }), { alignment: AlignmentType.CENTER }))
  children.push(para(run("TEACHER'S SCRIPT", { bold: true, size: 26 }), { alignment: AlignmentType.CENTER, spacing: { after: 240 } }))
  children.push(para(run(
    'Read each item aloud, slowly and twice. For a written item, wait while the children answer on their paper. '
    + 'For an item marked WATCH AND TICK, ask each child in turn (or watch them do it) and tick the checklist at the end.',
    { italics: true, size: 20 },
  ), { spacing: { after: 240 } }))

  for (const item of script.items) {
    children.push(para([
      run(`${item.number}.  `, { bold: true, size: 24 }),
      run(`Say: “${item.say}”`, { size: 24 }),
    ], { spacing: { after: 40 } }))
    const how = item.oral ? 'WATCH AND TICK — no writing on the paper' : 'The child answers on the paper'
    children.push(para(run(`${how}${item.marks ? ` · ${item.marks} mark${item.marks === 1 ? '' : 's'}` : ''}`, { italics: true, size: 18, color: '555555' }), { indent: { left: 400 }, spacing: { after: 160 } }))
  }

  if (script.checklistItems.length) {
    children.push(para(run('CLASS CHECKLIST — ORAL ITEMS', { bold: true, size: 24 }), { spacing: { before: 360, after: 120 } }))
    children.push(para(run('Tick (✓) when the child can do it; leave blank for "not yet".', { italics: true, size: 18 })))
    const header = new TableRow({
      tableHeader: true,
      children: [cell("Child's name", { bold: true, width: 34 }), ...script.checklistItems.map((i) => cell(`Q${i.number}`, { bold: true }))],
    })
    const rows = [header]
    for (let r = 0; r < DEFAULT_CHECKLIST_ROWS; r++) {
      rows.push(new TableRow({ children: [cell(`${r + 1}.`), ...script.checklistItems.map(() => cell(''))] }))
    }
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }))
    if (script.checklistTruncated) {
      children.push(para(run(`Only the first ${script.checklistItems.length} oral items fit across the page.`, { italics: true, size: 18 }), { spacing: { before: 120 } }))
    }
  }

  return new Document({
    creator: 'zedexams.com',
    title: sanitizeXmlText(`${assessment.title || 'Assessment'} — Teacher's script`),
    styles: { default: { document: { run: { font, size: 22 } } } },
    sections: [{ children }],
  })
}

export async function downloadTeacherScriptDocx(assessment, questions, filename = 'teachers-script.docx') {
  const doc = buildTeacherScriptDocument(assessment, questions)
  const blob = await Packer.toBlob(doc)
  await saveBlob(blob, filename)
}
