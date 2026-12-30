/**
 * The standard SBA sheet as HTML: one drawing for the studio's preview, the
 * Library and the PDF, so what a teacher sees is what comes out of the printer.
 *
 * Takes the data `buildSbaSheet` / `buildSbaScheme` make and only draws it.
 * Black on white with one light grey, so a photocopy of a photocopy still reads.
 * Every value is escaped here; the figures are our own catalogue's drawings.
 */

import { escapeHtml as safe } from '../../utils/htmlPdfExport.js'
import { renderDiagramSvg } from '../../curriculum/diagrams/diagramCatalog.js'
import { isNumberedFigure } from '../../../functions/shared/sba/sbaSheetCore.js'

const INK = '#111111'
const run = (r) => {
  const value = safe(r.text)
  return r.bold ? `<b>${value}</b>` : r.italic ? `<i>${value}</i>` : value
}
const runs = (list) => (list || []).map(run).join('')
const mark = (n) => (n ? `<span class="mk">[${safe(n)}]</span>` : '')
const rules = (n) => `<div class="lines">${'<div class="answer-line"></div>'.repeat(n)}</div>`
const field = (label, width) => `<div class="fld"><span>${safe(label)}:</span><i${width ? ` style="max-width:${width}mm"` : ''}></i></div>`

// Not "grid": the site's own .grid class lays the page's boxes out, and the
// sheet is drawn inside the page.
const table = (t) => `<table class="cells">
  ${t.headers.length ? `<thead><tr>${t.headers.map((h) => `<th>${safe(h)}</th>`).join('')}</tr></thead>` : ''}
  <tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${safe(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`

function figure(f) {
  const svg = f ? renderDiagramSvg(f.libraryKey, f.params, INK) : ''
  // A drawing with names or numbers round it needs the room; a plain shape does not.
  const wide = isNumberedFigure(f) || (f && /label/.test(String(f.params?.labels || ''))) ? ' wide' : ''
  return svg ? `<div class="fig${wide}">${svg}</div>` : ''
}

function block(b) {
  switch (b.t) {
    case 'p': return `<p>${runs(b.runs)}</p>`
    case 'list': return `<${b.ordered ? 'ol' : 'ul'}>${b.items.map((i) => `<li>${runs(i)}</li>`).join('')}</${b.ordered ? 'ol' : 'ul'}>`
    case 'table': return table(b)
    case 'field': return field(b.label)
    case 'lines': return rules(b.n)
    default: return ''
  }
}
const blocks = (list) => (list || []).map(block).join('')

function space(s) {
  switch (s?.kind) {
    case 'lines': return rules(s.n)
    case 'working': return `<div class="draw" style="height:${s.mm}mm"><span>Working</span></div>${field('Answer', 60)}`
    case 'drawing': return `<div class="draw" style="height:${s.mm}mm"><span>Draw here</span></div>`
    default: return ''
  }
}

/** The words of a question with its marks at the right-hand edge of the last line. */
function stem(list, marks) {
  // Only words sit beside the marks. A table or a line runs the full width.
  const cut = list.findIndex((b) => b.t !== 'p' && b.t !== 'list')
  const words = cut < 0 ? list : list.slice(0, cut)
  const rest = cut < 0 ? [] : list.slice(cut)
  if (!words.length && !marks) return blocks(rest)
  return `<div class="stem"><div class="words">${blocks(words)}</div>${mark(marks)}</div>${blocks(rest)}`
}

const question = (q) => `${q.section ? `<div class="sec">${safe(q.section)}</div>` : ''}
<div class="q${q.parts.length ? ' has-parts' : ''}"><div class="n">${safe(q.number)}.</div><div class="b">
  ${stem(q.blocks, q.parts.some((p) => p.marks) ? 0 : q.marks)}
  ${figure(q.figure)}${q.table ? table(q.table) : ''}
  ${q.parts.map((p) => `<div class="p"><div class="n">(${p.label})</div><div class="b">
    ${stem(p.blocks, p.marks)}${p.table ? table(p.table) : ''}${space(p.space)}</div></div>`).join('')}
  ${space(q.space)}
</div></div>`

const banner = (b, { left, right, name }) => `<div class="band">
  <div class="school">${safe(b.school || 'YOUR SCHOOL NAME')}</div>
  <div class="ttl">${b.line.map(safe).join(' &nbsp;·&nbsp; ')}</div>
  ${b.subject ? `<div class="subj">${safe(b.subject)}</div>` : ''}
  <div class="task">${safe(name || b.task)}</div>
</div>
<div class="meta"><span>${safe(left)}</span><span>${safe(right)}</span></div>`

/** The learner's sheet. */
export function sbaSheetBody(sheet) {
  return `<div class="sba">
  ${banner(sheet.band, { left: sheet.kind, right: sheet.time ? `Time: ${sheet.time}` : '' })}
  <div class="who"><span>NAME:</span><i></i><span>DATE:</span><i class="s"></i></div>
  <div class="who"><span>CLASS:</span><i></i><span>MARKS:</span><i class="s2"></i><span>/ ${safe(sheet.total ?? '____')}</span></div>
  ${sheet.instructions.length ? `<div class="ins"><b>INSTRUCTIONS</b><ol>${sheet.instructions.map((l) => `<li>${safe(l)}</li>`).join('')}</ol></div>` : ''}
  ${sheet.notesBox ? '<div class="draw" style="height:42mm;margin-bottom:5mm"><span>Notes</span></div>' : ''}
  ${sheet.stimulus ? `<div class="stim">${blocks(sheet.stimulus.blocks)}${figure(sheet.stimulus.figure)}</div>` : ''}
  ${sheet.brief.length ? `<div class="sec">Your task</div><div class="brief">${blocks(sheet.brief)}</div>` : ''}
  ${sheet.questions.map(question).join('')}
  ${sheet.writingLines ? rules(sheet.writingLines) : ''}
  <div class="end">END OF PAPER</div>
</div>`
}

const listed = (items, tag = 'ul') => `<${tag} class="run">${items.map((i) => `<li>${safe(i)}</li>`).join('')}</${tag}>`

function schemeRow(r) {
  const answer = blocks(r.blocks) || '<p>Mark by the points.</p>'
  const points = r.points.length
    ? r.points.map((p) => `<div class="pt"><span>${safe(p.text)}</span><b>${p.marks || ''}</b></div>`).join('')
    : '<div class="pt"><span>Correct answer</span></div>'
  return `<tr><td class="c"><b>${safe(r.no)}</b></td><td>${answer}</td><td>${points}</td><td class="c"><b>${r.marks || ''}</b></td></tr>`
}

/** The teacher's marking scheme, on a page of its own. */
export function sbaSchemeBody(scheme) {
  const { rows, criteria } = scheme
  return `<div class="sba scheme">
  ${banner(scheme.band, { left: scheme.band.task, right: 'Teacher’s copy', name: 'Marking scheme' })}
  ${scheme.assesses.length ? `<p class="assesses">${scheme.assesses.map(([k, v]) => `<b>${safe(k)}:</b> ${safe(v)}`).join(' &nbsp; ')}</p>` : ''}
  ${scheme.run.length ? `<div class="h">BEFORE AND DURING THE TASK</div>${listed(scheme.run)}` : ''}
  ${scheme.readAloud.length ? `<div class="h">READ THIS ALOUD</div><div class="stim">${blocks(scheme.readAloud)}</div>` : ''}
  ${rows.length ? `<div class="h">ANSWERS AND MARKS</div>
  <table class="cells sch"><colgroup><col style="width:9%"><col style="width:41%"><col style="width:40%"><col style="width:10%"></colgroup>
    <thead><tr><th>No.</th><th>Answer</th><th>What earns the marks</th><th>Marks</th></tr></thead>
    <tbody>${rows.map(schemeRow).join('')}
    ${scheme.total ? `<tr class="tot"><td colspan="3">TOTAL</td><td class="c">${safe(scheme.total)}</td></tr>` : ''}</tbody></table>` : ''}
  ${criteria.length ? `<div class="h">HOW TO AWARD THE MARKS</div>
  <table class="cells sch"><colgroup><col style="width:32%"><col style="width:58%"><col style="width:10%"></colgroup>
    <thead><tr><th>Criterion</th><th>What earns the marks</th><th>Marks</th></tr></thead>
    <tbody>${criteria.map((c) => `<tr><td><b>${safe(c.name)}</b></td><td>${safe(c.text)}</td><td class="c"><b>${safe(c.marks)}</b></td></tr>`).join('')}
    <tr class="tot"><td colspan="2">TOTAL</td><td class="c">${safe(scheme.rubricTotal)}</td></tr></tbody></table>` : ''}
  ${scheme.notes.length ? `<div class="h">MARKING NOTES</div>${listed(scheme.notes, 'ol')}` : ''}
</div>`
}

const SANS = 'Arial,"Liberation Sans",Helvetica,sans-serif'

// Every rule is under `.sba`, because the preview sits inside the app's page.
export const SBA_SHEET_CSS = `
.sba{font:11.5pt/1.45 "Times New Roman","Liberation Serif",Times,serif;color:#111;background:#fff;text-align:left}
.sba *{box-sizing:border-box}
.sba p,.sba ul,.sba ol{margin:0}.sba p+p{margin-top:3pt}
.sba ul{list-style:disc;padding-left:16pt}.sba ol{list-style:decimal;padding-left:18pt}
.sba b{font-weight:700}
.sba .band{background:#ececec;padding:8pt 10pt 9pt;text-align:center;font-family:${SANS};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sba .school{font-weight:700;font-size:14pt;line-height:1.25;letter-spacing:.3pt;text-transform:uppercase}
.sba .ttl{font-weight:700;font-size:9.5pt;margin-top:4pt;text-transform:uppercase}
.sba .subj{font-weight:900;font-size:21pt;line-height:1.12;margin-top:8pt;text-transform:uppercase}
.sba .task{font-weight:700;font-size:11pt;line-height:1.3;margin-top:4pt;text-transform:uppercase}
.sba .meta{display:flex;justify-content:space-between;gap:12pt;font:700 9.5pt/1.3 ${SANS};text-transform:uppercase;padding:6pt 0 5pt;border-bottom:1pt solid #111;margin-bottom:8pt}
.sba .who{display:flex;align-items:flex-end;gap:7pt;font-weight:700;font-size:11pt;height:24pt}
.sba .who span{white-space:nowrap}
.sba .who i{flex:1;border-bottom:1px solid #111;height:14pt;margin-right:9pt}.sba .who i.s{flex:0 0 42mm;margin-right:0}.sba .who i.s2{flex:0 0 26mm;margin-right:0}
.sba .ins{border:1px solid #111;padding:5pt 10pt;margin:11pt 0 10pt;font-size:11pt}.sba .ins>b{font:700 10pt ${SANS};letter-spacing:.3pt}
.sba .ins ol{margin-top:3pt}
.sba .stim{border:1px solid #111;padding:7pt 12pt;margin:10pt 0;font-size:11pt;line-height:1.4}
.sba .brief{margin-bottom:12pt}.sba .brief li{margin-bottom:2pt}
.sba .sec{font:700 10.5pt/1.3 ${SANS};text-transform:uppercase;border-bottom:1px solid #111;padding-bottom:3pt;margin:13pt 0 8pt;break-after:avoid;page-break-after:avoid}
.sba .q,.sba .p{display:flex}.sba .q{margin:0 0 13pt}.sba .p{margin-top:7pt}
.sba .q,.sba .p{break-inside:avoid;page-break-inside:avoid}.sba .q.has-parts{break-inside:auto;page-break-inside:auto}
.sba .n{flex:0 0 8mm;font-weight:700}.sba .p .n{font-weight:400}.sba .b{flex:1;min-width:0}
.sba .stem{display:flex;justify-content:space-between;gap:8mm;break-after:avoid;page-break-after:avoid}.sba .words{flex:1;min-width:0}
.sba .mk{align-self:flex-end;font-weight:700;white-space:nowrap}
.sba .lines{margin-top:3pt}.sba .answer-line{height:8.5mm;border-bottom:1px solid #333;break-inside:avoid;page-break-inside:avoid}
.sba .fld{display:flex;align-items:flex-end;gap:6pt;height:8.5mm}.sba .fld i{flex:1;border-bottom:1px solid #333}
.sba .fig{margin:7pt auto 5pt;max-width:138mm;text-align:center;break-inside:avoid;page-break-inside:avoid}.sba .fig svg{display:inline-block;max-width:100%;max-height:52mm;height:auto}.sba .fig.wide svg{max-height:92mm}
.sba .cells{width:100%;border-collapse:collapse;margin:7pt 0 3pt;font-size:11pt;line-height:1.35;table-layout:fixed}
.sba .cells th,.sba .cells td{border:1px solid #111;padding:3.2pt 7pt;text-align:left;vertical-align:middle;height:7mm;overflow-wrap:break-word}
.sba .cells th{background:#ececec;font:700 9.5pt/1.3 ${SANS};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sba .cells tr{break-inside:avoid;page-break-inside:avoid}.sba .cells thead{display:table-header-group}
.sba .draw{border:1px solid #111;margin-top:6pt;position:relative;break-inside:avoid;page-break-inside:avoid}.sba .draw span{position:absolute;left:6pt;top:4pt;font-size:9pt;font-style:italic;color:#444}
.sba .end{text-align:center;font:700 10pt/1.3 ${SANS};letter-spacing:.5pt;border-top:1px solid #111;padding-top:6pt;margin-top:18pt}
.sba .h{font:700 10.5pt/1.3 ${SANS};border-bottom:1px solid #111;padding-bottom:3pt;margin:10pt 0 5pt;break-after:avoid;page-break-after:avoid}
.sba.scheme{font-size:11pt;line-height:1.36}
.sba.scheme .band{padding:6pt}.sba.scheme .subj{font-size:19pt;margin-top:6pt}
.sba .assesses{font-size:9.5pt;line-height:1.35}.sba .run{font-size:10.5pt}
.sba .cells.sch{font-size:10pt}.sba .cells.sch td{vertical-align:top;height:auto;padding:2.8pt 6pt}
.sba .cells.sch .c{text-align:center}.sba .pt{display:flex;justify-content:space-between;gap:8pt}.sba .pt b{font-weight:400}
.sba .cells .tot td{font-weight:700;background:#ececec;-webkit-print-color-adjust:exact;print-color-adjust:exact}
`
