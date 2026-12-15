/**
 * Export a test's results analysis as a Word (.docx) file for the head
 * teacher: a school cover page, then the summary, boys and girls, grade
 * bands, the questions most learners got wrong (when the test was marked
 * one column per question), and the best learners / learners who need help.
 *
 * Takes the ready-made analysis object (analyseRecord in
 * src/features/register/lib/resultsAnalysis.js) plus display meta, so this
 * module does no maths of its own and stays below the feature layer.
 */

import { saveBlob } from '../../utils/saveBlob.js'
import { sanitizeXmlText } from '../../utils/xmlText.js'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import { attributionSection } from '../../utils/docxAttribution.js'

const CELL_BORDER = {
  top:    { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  left:   { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  right:  { style: BorderStyle.SINGLE, size: 4, color: '000000' },
}

const text = (str, opts = {}) => new TextRun({ text: sanitizeXmlText(String(str ?? '')), size: 20, ...opts })
const para = (runs, opts = {}) => new Paragraph({
  children: Array.isArray(runs) ? runs : [runs],
  spacing: { after: 60 },
  ...opts,
})
const centred = (str, size, opts = {}) => new Paragraph({
  children: [text(str, { bold: true, size, ...opts })],
  alignment: AlignmentType.CENTER,
  spacing: { after: 160 },
})
const heading = (str) => new Paragraph({
  children: [text(str, { bold: true, size: 24 })],
  spacing: { before: 240, after: 120 },
})

function cell(value, { bold = false, center = false, widthPct } = {}) {
  return new TableCell({
    children: [para(text(value, { bold }), center ? { alignment: AlignmentType.CENTER } : {})],
    ...(widthPct ? { width: { size: widthPct, type: WidthType.PERCENTAGE } } : {}),
    borders: CELL_BORDER,
  })
}

function table(headers, rows, widths = []) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h, i) => cell(h, { bold: true, center: true, widthPct: widths[i] })),
      }),
      ...rows.map((r) => new TableRow({
        children: r.map((v, i) => cell(v, { center: i > 0 && typeof v === 'number', widthPct: widths[i] })),
      })),
    ],
  })
}

function coverChildren(meta, analysis) {
  const classLine = [meta.className, meta.gradeLabel].filter(Boolean).join(' · ')
  const termLine = [meta.term, meta.year].filter(Boolean).join(' ')
  return [
    new Paragraph({ children: [], spacing: { before: 1800 } }),
    centred(meta.school || 'SCHOOL NAME', 40),
    centred('RESULTS ANALYSIS', 36),
    centred(meta.title || '', 28, { bold: false }),
    centred(meta.subject ? `Subject: ${meta.subject}` : '', 24, { bold: false }),
    centred(classLine ? `Class: ${classLine}` : '', 24, { bold: false }),
    centred(termLine ? `Term: ${termLine}` : '', 24, { bold: false }),
    centred(`Learners who sat: ${analysis.overall.sat} of ${analysis.overall.enrolled}`, 24, { bold: false }),
    new Paragraph({ children: [], spacing: { before: 1200 } }),
    para(text(`Class teacher: ${meta.teacherName || '______________________'}      Signature: ____________`)),
    para(text('Head teacher: ______________________      Signature: ____________')),
    para(text('Date: ______________________')),
    new Paragraph({ children: [new PageBreak()] }),
  ]
}

function bodyChildren(analysis) {
  const o = analysis.overall
  const g = analysis.byGender
  const out = []

  out.push(heading('1. Summary'))
  out.push(table(['Item', 'Result'], [
    ['Learners on the class list', o.enrolled],
    ['Learners who sat', o.sat],
    ['Absent', o.absent],
    ['Passed (50% and above)', o.passed],
    ['Failed', o.failed],
    ['Pass rate', `${o.passRate}%`],
    ['Class average', `${o.average}% (${o.averageMark} out of ${analysis.maxTotal})`],
    ['Highest mark', `${o.highest} (${o.highestPercent}%)`],
    ['Lowest mark', `${o.lowest} (${o.lowestPercent}%)`],
  ], [60, 40]))

  out.push(heading('2. Boys and girls'))
  const genderRows = [
    ['Boys', g.boys.sat, g.boys.passed, g.boys.failed, `${g.boys.passRate}%`, `${g.boys.average}%`],
    ['Girls', g.girls.sat, g.girls.passed, g.girls.failed, `${g.girls.passRate}%`, `${g.girls.average}%`],
  ]
  if (g.unknown.sat > 0) {
    genderRows.push(['Not recorded', g.unknown.sat, g.unknown.passed, g.unknown.failed, `${g.unknown.passRate}%`, `${g.unknown.average}%`])
  }
  genderRows.push(['Total', o.sat, o.passed, o.failed, `${o.passRate}%`, `${o.average}%`])
  out.push(table(['', 'Sat', 'Passed', 'Failed', 'Pass rate', 'Average'], genderRows))

  out.push(heading('3. Grades'))
  out.push(table(
    ['Grade', 'Learners', 'Share'],
    analysis.bands.map((b) => [`${b.label} (${b.min}%+)`, b.count, `${b.percent}%`]),
    [50, 25, 25],
  ))

  if (analysis.perQuestion) {
    out.push(heading('4. Question by question'))
    out.push(para(text('A learner failed a question when they scored less than half of its marks.', { italics: true })))
    out.push(table(
      ['Question', 'Topic', 'Out of', 'Average', 'Failed', 'Failed %'],
      analysis.questions.map((q) => [q.name, q.topic || '', q.max, q.averageMark, q.failedCount, `${q.failRate}%`]),
      [12, 38, 12, 12, 12, 14],
    ))

    out.push(heading('5. To re-teach'))
    if (analysis.reteach.length === 0) {
      out.push(para(text('No question was failed by half the class or more.')))
    } else {
      out.push(table(
        ['Question', 'Topic', 'Learners who failed'],
        analysis.reteach.map((q) => [q.name, q.topic || '', `${q.failedCount} of ${o.sat} (${q.failRate}%)`]),
        [15, 50, 35],
      ))
    }
    if (analysis.topics.length > 0) {
      out.push(heading('Topics, weakest first'))
      out.push(table(
        ['Topic', 'Questions', 'Class average'],
        analysis.topics.map((t) => [t.topic, t.questions.join(', '), `${t.averagePercent}%`]),
        [45, 35, 20],
      ))
    }
  }

  const n = analysis.perQuestion ? 6 : 4
  out.push(heading(`${n}. Best learners`))
  out.push(table(
    ['Position', 'Name', 'Mark', '%'],
    analysis.best.map((r) => [r.position, r.fullName, r.total, `${r.percentage}%`]),
    [15, 55, 15, 15],
  ))

  out.push(heading(`${n + 1}. Learners who need help`))
  if (analysis.needHelp.length === 0) {
    out.push(para(text('Every learner who sat passed.')))
  } else {
    out.push(table(
      analysis.perQuestion ? ['Name', '%', 'Questions failed'] : ['Name', 'Mark', '%'],
      analysis.needHelp.map((r) => (analysis.perQuestion
        ? [r.fullName, `${r.percentage}%`, r.failedQuestions.join(', ')]
        : [r.fullName, r.total, `${r.percentage}%`])),
      analysis.perQuestion ? [30, 10, 60] : [60, 20, 20],
    ))
  }

  if (analysis.absentLearners.length > 0) {
    out.push(heading('Absent'))
    out.push(para(text(analysis.absentLearners.map((a) => a.fullName).join(', '))))
  }

  out.push(heading('Teacher’s remarks and action plan'))
  for (let i = 0; i < 5; i += 1) out.push(para(text('_'.repeat(90))))
  return out
}

/** Build the docx Document (exported for the node test). */
export function buildResultsAnalysisDocument(analysis, meta = {}, { attribution = false } = {}) {
  return new Document({
    sections: [
      {
        ...attributionSection({ attribution }),
        children: [...coverChildren(meta, analysis), ...bodyChildren(analysis)],
      },
    ],
  })
}

export async function downloadResultsAnalysisDocx(analysis, meta, filename = 'results-analysis.docx', opts = {}) {
  const doc = buildResultsAnalysisDocument(analysis, meta, opts)
  const blob = await Packer.toBlob(doc)
  await saveBlob(blob, filename)
}
