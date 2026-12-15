/**
 * resultsAnalysisPrint — the printed results analysis.
 *
 * The phone screen is built to be looked at (rings, coloured tiles, tabs);
 * paper needs something else: black ink, tables a head teacher can file,
 * the school's name at the top and lines to sign. So printing does not print
 * the screen. It opens this standalone A4 document (the same approach the
 * Lesson Plan Studio uses), which prints only the report and never the app
 * around it.
 *
 * Pure: takes the analyseRecord() result and the test's details, returns an
 * HTML string. Every value is escaped, because learner names and topics are
 * typed by teachers.
 */

const PASS_NOTE = 'Pass is 50% and above. A question counts as failed when a learner scored less than half its marks.'

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const e = escapeHtml

function row(cells, tag = 'td') {
  return `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`
}

function table(headers, rows, cls = '') {
  return `<table class="${cls}"><thead>${row(headers.map(e), 'th')}</thead><tbody>${rows.join('')}</tbody></table>`
}

function meter(percent) {
  const w = Math.max(0, Math.min(100, Number(percent) || 0))
  return `<span class="meter"><span style="width:${w}%"></span></span>`
}

const CSS = `
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; }
body { font: 10.5pt/1.4 Arial, Helvetica, sans-serif; max-width: 182mm; margin: 0 auto; padding: 8mm 0; }
@media print { body { padding: 0; max-width: none; } }
header { text-align: center; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 10px; }
header .school { font-size: 15pt; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; }
header .doc { font-size: 12pt; font-weight: 700; margin-top: 2px; }
dl.details { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px 14px; margin: 0 0 12px; }
dl.details div { border-bottom: 1px solid #bbb; padding: 2px 0; }
dl.details dt { display: inline; font-weight: 700; }
dl.details dd { display: inline; margin: 0 0 0 4px; }
h2 { font-size: 11pt; margin: 14px 0 5px; padding-bottom: 2px; border-bottom: 1px solid #111; break-after: avoid; }
table { width: 100%; border-collapse: collapse; margin: 0 0 6px; }
th, td { border: 1px solid #888; padding: 3px 5px; text-align: left; vertical-align: top; }
th { background: #eee; font-size: 9pt; }
tr { break-inside: avoid; }
td.n, th.n { text-align: center; }
.summary td { width: 16.6%; text-align: center; }
.summary .big { display: block; font-size: 14pt; font-weight: 700; }
.summary .lab { font-size: 8.5pt; color: #444; }
.meter { display: inline-block; width: 60px; height: 7px; border: 1px solid #555; vertical-align: middle; margin-right: 5px; }
.meter span { display: block; height: 100%; background: #555; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.note { font-size: 8.5pt; color: #444; margin: 2px 0 6px; }
.flag { font-weight: 700; }
.lines p { border-bottom: 1px solid #777; height: 18px; margin: 0; }
.sign { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 22px; }
.sign div { border-top: 1px solid #111; padding-top: 3px; font-size: 9pt; }
footer { margin-top: 12px; font-size: 8pt; color: #555; text-align: center; }
`

/**
 * Build the printable report.
 * @param {object} analysis  analyseRecord() result
 * @param {object} meta      { school, className, gradeLabel, subject, title, term, year, date }
 * @param {object} [opts]    { autoPrint: true to open the print dialog on load }
 */
export function buildResultsAnalysisPrintHtml(analysis, meta = {}, { autoPrint = false } = {}) {
  const o = analysis.overall
  const g = analysis.byGender
  const date = meta.date || new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const classLabel = [meta.className, meta.gradeLabel].filter(Boolean).join(' · ')
  const termLabel = [meta.term, meta.year].filter(Boolean).join(' ')

  const details = [
    ['Test', meta.title], ['Subject', meta.subject], ['Class', classLabel],
    ['Term', termLabel], ['Out of', analysis.maxTotal], ['Date', date],
  ].map(([k, v]) => `<div><dt>${e(k)}:</dt><dd>${e(v || '—')}</dd></div>`).join('')

  const summary = `<table class="summary"><tbody><tr>${[
    [`${o.sat} / ${o.enrolled}`, 'Learners who sat'],
    [`${o.passRate}%`, `Pass rate (${o.passed} passed)`],
    [`${o.average}%`, `Average (${o.averageMark} / ${analysis.maxTotal})`],
    [`${o.highestPercent}%`, 'Highest'],
    [`${o.lowestPercent}%`, 'Lowest'],
    [String(o.absent), 'Absent'],
  ].map(([v, l]) => `<td><span class="big">${e(v)}</span><span class="lab">${e(l)}</span></td>`).join('')}</tr></tbody></table>`

  const genderRows = [['Boys', g.boys], ['Girls', g.girls], ...(g.unknown.sat ? [['Not recorded', g.unknown]] : [])]
    .map(([label, s]) => row([e(label), s.sat, s.passed, s.sat - s.passed, `${s.passRate}%`, `${s.average}%`]
      .map((c, i) => (i === 0 ? c : `<span>${e(c)}</span>`))))
  const genderTotal = row(['<b>All</b>', o.sat, o.passed, o.failed, `${o.passRate}%`, `${o.average}%`]
    .map((c, i) => (i === 0 ? c : `<b>${e(c)}</b>`)))

  const bands = analysis.bands.map((b) => row([e(b.label), e(b.count), `${meter(b.percent)}${e(b.percent)}%`]))

  let questionsHtml = ''
  if (analysis.perQuestion) {
    const qRows = analysis.questions.map((q) => row([
      `<b>${e(q.name)}</b>`, e(q.topic || ''), e(q.max), e(q.averageMark),
      e(q.failedCount), `${meter(q.failRate)}${e(q.failRate)}%${q.failRate >= 50 ? ' <span class="flag">*</span>' : ''}`,
    ]))
    const reteach = analysis.reteach.length
      ? `<p>${analysis.reteach.map((q) => `<b>${e(q.name)}</b>${q.topic ? ` (${e(q.topic)})` : ''}: ${e(q.failedCount)} of ${e(o.sat)} failed`).join('; ')}.</p>`
      : '<p>No question was failed by half the class or more.</p>'
    const topics = analysis.topics.map((t) => row([e(t.topic), e(t.questions.join(', ')), `${meter(t.averagePercent)}${e(t.averagePercent)}%`]))
    questionsHtml = `
<h2>Question by question</h2>
${table(['Q', 'Topic', 'Out of', 'Average mark', 'Failed', '% failed'], qRows)}
<p class="note">* Failed by half the class or more.</p>
<h2>Questions to re-teach</h2>
${reteach}
${topics.length ? `<h2>Topics, weakest first</h2>${table(['Topic', 'Questions', 'Class average'], topics)}` : ''}`
  }

  const best = analysis.best.map((r) => row([e(r.position), e(r.fullName), e(r.gender || ''), `${e(r.total)}`, `${e(r.percentage)}%`]))
  const help = analysis.needHelp.map((r) => row([
    e(r.fullName), `${e(r.percentage)}%`, e((r.failedQuestions || []).join(', ') || '—'),
  ]))
  const absent = analysis.absentLearners.length
    ? `<p><b>Absent:</b> ${analysis.absentLearners.map((a) => e(a.fullName)).join(', ')}</p>`
    : ''

  const script = autoPrint
    ? `<script>(function(){function go(){try{window.focus();window.print();}catch(e){}}if(document.readyState==='complete'){setTimeout(go,300);}else{window.addEventListener('load',function(){setTimeout(go,300);});}})();</script>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(['Results analysis', meta.title, classLabel].filter(Boolean).join(' - '))}</title>
<style>${CSS}</style>
</head>
<body>
<header>
  <div class="school">${e(meta.school || 'School name')}</div>
  <div class="doc">Results Analysis</div>
</header>
<dl class="details">${details}</dl>
<h2>Summary</h2>
${summary}
<p class="note">${e(PASS_NOTE)}</p>
<div class="cols">
  <div><h2>Boys and girls</h2>${table(['', 'Sat', 'Passed', 'Failed', 'Pass rate', 'Average'], [...genderRows, genderTotal])}</div>
  <div><h2>Grades</h2>${table(['Grade', 'Learners', 'Share'], bands)}</div>
</div>
${questionsHtml}
<div class="cols">
  <div><h2>Best learners</h2>${table(['Pos', 'Name', 'Sex', 'Mark', '%'], best)}</div>
  <div><h2>Learners who need help</h2>${help.length ? table(['Name', '%', 'Questions failed'], help) : '<p>Every learner who sat passed.</p>'}</div>
</div>
${absent}
<h2>Teacher's remarks</h2>
<div class="lines"><p></p><p></p><p></p></div>
<div class="sign"><div>Class teacher: name and signature</div><div>Head teacher: name and signature</div></div>
<footer>Made with ZedExams</footer>
${script}
</body>
</html>`
}

/**
 * Open the report in its own window and print it, so only the report reaches
 * the printer. Returns false when the browser blocked the window.
 */
export function printResultsAnalysis(analysis, meta) {
  if (typeof window === 'undefined') return false
  const win = window.open('', '_blank', 'width=900,height=1100')
  if (!win) return false
  win.document.open()
  win.document.write(buildResultsAnalysisPrintHtml(analysis, meta, { autoPrint: true }))
  win.document.close()
  return true
}
