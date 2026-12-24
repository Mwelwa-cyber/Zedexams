/**
 * Printing a Teacher's Guide: one black-and-white A4 document with every
 * period and every answer, the school's name on top. No colour and no
 * shading, so it prints and photocopies the same on any machine.
 *
 * Same contract as the exporters in engines/export-engine: a pure HTML
 * builder (tested in guidePrint.test.js) and thin wrappers around it.
 */
import { makePdfExporter, escapeHtml as safe } from '../../../utils/htmlPdfExport.js'

const list = (items, tag = 'ul') => (items?.length
  ? `<${tag}>${items.map((line) => `<li>${safe(line)}</li>`).join('')}</${tag}>`
  : '')
const block = (title, body) => (body ? `<section class="block"><h3>${safe(title)}</h3>${body}</section>` : '')
const para = (text) => (text ? `<p>${safe(text)}</p>` : '')
const pairs = (rows, q, a) => (rows?.length
  ? `<table><tbody>${rows.map((r) => `<tr><td>${safe(r[q])}</td><td class="ans">${safe(r[a])}</td></tr>`).join('')}</tbody></table>`
  : '')

function periodHtml(period, index) {
  const steps = (period.steps || []).map((s) => `<tr>
      <td class="when"><b>${safe(s.when)}</b>${s.mins ? `<br>${safe(s.mins)}` : ''}</td>
      <td>${safe(s.what)}</td>
    </tr>`).join('')
  return `
  <h2>${safe(period.label || `Period ${index + 1}`)}: ${safe(period.title)}</h2>
  ${block('Background for you', list(period.background))}
  ${steps ? block('Lesson steps', `<table><tbody>${steps}</tbody></table>`) : ''}
  ${block('What to say', list((period.say || []).map((line) => `“${line}”`)))}
  ${block('Questions to ask, with answers', pairs(period.ask, 'q', 'a'))}
  ${block(`Activity: ${period.activity?.title || ''}`, pairs(period.activity?.rows, 'q', 'a'))}
  ${period.exit?.q ? block('Exit question', `${para(period.exit.q)}<p><b>A good answer:</b> ${safe(period.exit.a)}</p>`) : ''}
  ${block('If most get it wrong', para(period.reteach))}
  ${block('Help: for learners who are behind', para(period.help))}
  ${block('Stretch: for fast finishers', para(period.stretch))}
  ${block('Teach this part with care', list(period.care))}`
}

export function buildGuidePrintableHtml(guide, { schoolName = '' } = {}) {
  const periods = guide?.periods || []
  const answers = guide?.answers || {}
  const quiz = answers.quiz || []
  const facts = [
    `Grade ${guide?.grade}`,
    guide?.subject,
    periods.length ? `${periods.length} ${periods.length === 1 ? 'period' : 'periods'} of ${guide.minutesPerPeriod} minutes` : '',
  ].filter(Boolean).join(' · ')
  const mixups = (guide?.mixups || [])
    .map((m) => `<li><b>Learners may say:</b> “${safe(m.wrong)}”<br><b>Right:</b> ${safe(m.right)}</li>`).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${safe(guide?.title)} — Teacher's Guide</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{font-family:"Times New Roman",Georgia,serif;color:#000;background:#fff;font-size:11.5pt;line-height:1.4}
  body{padding:22px 30px;max-width:210mm;margin:0 auto}
  .top{display:flex;justify-content:space-between;gap:16px;border-bottom:1.5px solid #000;padding-bottom:6px;margin-bottom:12px}
  .school{font-weight:700;font-size:13pt}
  h1{font-size:17pt;line-height:1.2}
  .facts{margin:2px 0 10px}
  h2{font-size:14pt;margin:18px 0 6px;border-bottom:1px solid #000;padding-bottom:2px}
  h3{font-size:11.5pt;margin:0 0 3px}
  .block{margin:9px 0}
  ul,ol{padding-left:20px}
  li{margin:2px 0}
  p{margin:2px 0}
  table{width:100%;border-collapse:collapse}
  td{border:1px solid #000;padding:4px 7px;vertical-align:top}
  .when{width:22%}
  .ans{width:42%}
  .answers{columns:2;column-gap:26px}
  h2,h3{break-after:avoid;page-break-after:avoid}
  li,tr{break-inside:avoid;page-break-inside:avoid}
  @page{size:A4;margin:14mm 15mm}
  @media print{body{padding:0;max-width:none}}
</style>
</head>
<body>
  <div class="top"><div class="school">${safe(schoolName)}</div><div>Teacher's Guide</div></div>
  <h1>${safe(guide?.title)}</h1>
  <p class="facts">${safe(facts)}</p>
  ${block('By the end, learners can', list(guide?.outcomes))}
  ${block('Big ideas for you', list(guide?.bigIdeas))}
  ${block('Key words', para((guide?.keyWords || []).join(', ')))}
  ${block('You\'ll need', list(guide?.needs))}
  ${periods.map(periodHtml).join('')}
  <h2>For the whole topic</h2>
  ${block('Zambian examples to use', list(guide?.examples))}
  ${mixups ? block('Watch for these mix-ups', `<ul>${mixups}</ul>`) : ''}
  <h2>Answers</h2>
  ${quiz.length ? block(`Practice quiz (${quiz.length} questions)`, `<ol class="answers">${quiz.map((q) => `<li><b>${safe(q.letter)}</b> ${safe(q.text)}</li>`).join('')}</ol>`) : ''}
  ${block('Check yourself (in the note)', list(answers.sectionChecks, 'ol'))}
  ${block('Quick check (in the note)', list(answers.quickChecks, 'ol'))}
</body>
</html>`
}

const exporter = makePdfExporter(buildGuidePrintableHtml, { emptyMessage: 'There is no guide to print.' })

export function guideFileName(title) {
  const base = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return `${base || 'guide'}-teachers-guide.pdf`
}

/** Opens the print dialog. Call it straight from the press, or it is blocked. */
export const printGuide = (guide, opts) => exporter.print(guide, opts)

/** Saves the same document as a PDF, for the Android app, which cannot print a page. */
export const saveGuidePdf = (guide, opts) => exporter.download(guide, guideFileName(guide?.title), opts)
