/**
 * attendanceExportService — print + export for the Class Register Studio.
 *
 * One shared EXPORT MODEL (buildRegisterExportModel) feeds every output —
 * official A4-landscape register, term summary, individual learner report,
 * CSV, Excel and Word — and all totals in it come from attendanceCalculator,
 * so a printed percentage can never disagree with the screen.
 *
 * The on-screen PAPER PREVIEW (buildPaperPreview) is not a second renderer:
 * it emits the very same page markup and the same BASE_PRINT_CSS the printer
 * gets, on a sheet sized to A4 instead of a `@page` box. A preview and its
 * printout cannot drift because there is only one builder per document.
 *
 * The model + HTML builders are pure string/JSON functions (tested under
 * plain node by scripts/test-attendance-export.mjs); the download/print
 * helpers at the bottom are browser-only and lazy-load their heavy deps.
 */

import {
  computeLearnerTotals,
  computeClassSummary,
  countMarkedDays,
  formatPercent,
  isLearnerEligibleOn as isEligible,
  monthLabel,
} from '../../../utils/attendanceCalculator.js'
import {
  registerDays,
  groupDaysByMonth,
  groupDaysByWeek,
  formatDateLong,
} from '../../../utils/attendanceCalendarResolver.js'
import { ATTENDANCE_STATUSES, ATTENDANCE_STATUS_ORDER } from '../../../utils/attendanceConstants.js'
import {
  classPercentageNote, countsMarkedDaysOnly, learnerPercentageNote,
} from '../../../utils/attendanceMarkingText.js'

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function symbolCell(record, eligible) {
  if (!eligible) return { text: '–', color: '#9ca3af' }
  const cfg = record?.status ? ATTENDANCE_STATUSES[record.status] : null
  if (!cfg) return { text: '', color: '#111827' }
  return { text: cfg.symbol, color: cfg.printColor }
}

/**
 * The shared export model. `range` ({ from, to } ISO dates, both optional)
 * narrows to a month or custom window; future dates never export.
 */
export function buildRegisterExportModel({
  register,
  school,
  teacherName,
  termInfo,
  daysWithRecords,
  roster,
  policy,
  range,
  printedOn,
  fallbackSchoolName = '',
}) {
  const termWindow = { startDate: termInfo?.startDate, endDate: termInfo?.endDate }
  const termDays = registerDays(daysWithRecords || []).filter((d) => !d.isFuture)
  let days = termDays
  if (range?.from) days = days.filter((d) => d.date >= range.from)
  if (range?.to) days = days.filter((d) => d.date <= range.to)

  const learners = [...(roster || [])]
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((learner, i) => ({
      learner,
      position: i + 1,
      totals: computeLearnerTotals({ learner, days, term: termWindow, policy }),
      // The whole term so far, whatever dates are being printed: what a month
      // page's "Term totals" columns state.
      termTotals: computeLearnerTotals({ learner, days: termDays, term: termWindow, policy }),
    }))

  // What the "how did they do in these dates" columns are called beside the
  // term's own. Null when the dates ARE the whole term so far.
  const part = days.length !== termDays.length
  const monthOf = (d) => d.date.slice(0, 7)
  const wholeMonth = part && days.length > 0
    && days.length === termDays.filter((d) => monthOf(d) === monthOf(days[0])).length
    && days.every((d) => monthOf(d) === monthOf(days[0]))
  const rangeName = !part ? null : wholeMonth ? 'this month' : 'these dates'

  const summary = computeClassSummary({
    learners: roster || [],
    days,
    term: termWindow,
    policy,
    todayIso: printedOn || null,
  })

  const months = groupDaysByMonth(days).map((month) => ({
    ...month,
    weeks: groupDaysByWeek(month.days, termInfo?.startDate),
  }))

  return {
    school: {
      // fallbackSchoolName is the school on the teacher's account — used
      // only when there is no school profile and the class names none, so
      // the header prints the school instead of the word "School".
      name: school?.schoolName || register?.school || fallbackSchoolName || 'School',
      address: school?.address || '',
      logoUrl: school?.schoolLogoUrl || '',
      motto: school?.motto || '',
    },
    className: register?.className || '',
    grade: register?.grade || '',
    teacherName: teacherName || '',
    academicYear: termInfo?.year ?? register?.year ?? '',
    termLabel: termInfo?.termLabel || register?.term || '',
    termWindow,
    // The rule this register's percentages follow, for anything worked out
    // from the model later (the learner report's months).
    policy,
    countsMarkedOnly: countsMarkedDaysOnly(policy),
    // School days still not marked, over the whole term so far: what a month
    // page prints beside its term percentages. `summary.marking` is the same
    // count for the chosen dates.
    termMarking: countMarkedDays({ learners: roster || [], days: termDays, term: termWindow }),
    rangeName,
    printedOn: printedOn || '',
    // Part of a term is never headed as the whole of it.
    summaryTitle: (range?.from || range?.to) && days.length
      ? `ATTENDANCE SUMMARY: ${formatDateLong(days[0].date)} to ${formatDateLong(days[days.length - 1].date)}`
      : 'TERM ATTENDANCE SUMMARY',
    days,
    months,
    learners,
    summary,
  }
}

const BASE_PRINT_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; background: #fff; }
  .page { page-break-after: always; padding: 24px 28px; position: relative; min-height: 96vh; }
  .page:last-child { page-break-after: auto; }
  header.reg { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 10px; }
  header.reg img { height: 52px; width: 52px; object-fit: contain; }
  header.reg h1 { font-size: 16px; letter-spacing: 0.5px; }
  header.reg .sub { font-size: 11px; color: #374151; }
  .meta { display: flex; flex-wrap: wrap; gap: 14px; font-size: 11px; margin-bottom: 8px; }
  .meta b { font-weight: 700; }
  /* Each cell draws its right and bottom line only: the PDF maker draws both
     lines of a collapsed border, side by side. */
  table.reg { border-collapse: separate; border-spacing: 0; width: 100%; border: solid #6b7280; border-width: 1px 0 0 1px; }
  table.reg th, table.reg td { border: solid #6b7280; border-width: 0 1px 1px 0; font-size: 9px; padding: 2px 3px; text-align: center; }
  table.reg th { background: #f3f4f6; font-weight: 700; }
  table.reg td.name, table.reg th.name { text-align: left; white-space: nowrap; max-width: 150px; overflow: hidden; }
  .note { font-size: 10px; margin-top: 8px; }
  .legend { font-size: 10px; margin-top: 4px; }
  .legend span { margin-right: 12px; }
  .signatures { display: flex; gap: 40px; margin-top: 26px; font-size: 11px; }
  .signatures .line { border-top: 1px solid #111827; padding-top: 3px; flex: 0 1 200px; }
  .page.dense header.reg { gap: 10px; padding-bottom: 4px; margin-bottom: 5px; }
  .page.dense header.reg img { height: 40px; width: 40px; }
  .page.dense header.reg h1 { font-size: 14px; }
  .page.dense header.reg .sub { font-size: 10px; line-height: 1.15; }
  .page.dense .meta { font-size: 10px; margin-bottom: 4px; }
  .page.dense table.reg th { padding: 0 2px; font-size: 8.5px; line-height: 1.15; }
  .page.dense table.reg td { height: var(--row); font-size: var(--row-font); padding: 0 3px 1.5px; line-height: 1; }
  .page.dense .note { font-size: 9px; margin-top: 4px; }
  .page.dense .legend { font-size: 9px; margin-top: 2px; }
  .page.dense .signatures { margin-top: 16px; font-size: 10px; }
  .pagefoot { position: absolute; bottom: 10px; left: 28px; right: 28px; display: flex; justify-content: space-between; font-size: 9px; color: #6b7280; }
`

/**
 * How many learners one landscape sheet holds with the key and the signature
 * lines still on it. A bigger class is split evenly over sheets that each
 * repeat the headings, so no sheet ends with two learners on it.
 */
const LEARNERS_PER_SHEET = 50
/** From here the sheet closes up: smaller heading, rows sized to fit. */
const DENSE_FROM = 24
/** Room for table rows on a closed-up sheet, in CSS px (A4 landscape). */
const DENSE_ROWS_PX = 518

function learnerSheets(learners) {
  const total = learners.length
  const sheets = Math.max(1, Math.ceil(total / LEARNERS_PER_SHEET))
  const size = Math.ceil(total / sheets) || 1
  return Array.from({ length: sheets }, (_, i) => ({
    learners: learners.slice(i * size, (i + 1) * size),
    lastSheet: i === sheets - 1,
    // Only a class split over sheets needs to say which learners these are.
    learnersLabel: sheets === 1 ? '' : `${i * size + 1} to ${Math.min(total, (i + 1) * size)} of ${total}`,
  }))
}

/** The <section> tag of one sheet of `count` learners, rows sized to fit. */
function sheetTag(count) {
  if (count < DENSE_FROM) return '<section class="page">'
  // One more row than learners: the class totals underneath.
  const height = Math.min(15, Math.floor((DENSE_ROWS_PX / (count + 1)) * 10) / 10)
  const font = Math.min(9.5, Math.round((height - 2.6) * 10) / 10)
  return `<section class="page dense" style="--row:${height}px;--row-font:${font}px">`
}

/** The learner's admission number, which is not their row number. */
function admissionNo(learner) {
  return learner.admissionNumber || ''
}

function headerHtml(model, title, learnersLabel = '') {
  return `<header class="reg">
    ${model.school.logoUrl ? `<img src="${esc(model.school.logoUrl)}" alt="" />` : ''}
    <div>
      <h1>${esc(model.school.name).toUpperCase()}</h1>
      <div class="sub">${esc(model.school.address)}</div>
      <div class="sub"><b>${esc(title)}</b></div>
    </div>
  </header>
  <div class="meta">
    <span><b>Academic year:</b> ${esc(model.academicYear)}</span>
    <span><b>Term:</b> ${esc(model.termLabel)}</span>
    <span><b>Class:</b> ${esc(model.className)}</span>
    <span><b>Class teacher:</b> ${esc(model.teacherName)}</span>
    ${learnersLabel ? `<span><b>Learners:</b> ${esc(learnersLabel)}</span>` : ''}
  </div>`
}

function legendHtml() {
  return `<p class="legend">${ATTENDANCE_STATUS_ORDER.map((s) => {
    const cfg = ATTENDANCE_STATUSES[s]
    return `<span><b style="color:${cfg.printColor}">${cfg.symbol}</b> = ${cfg.label}</span>`
  }).join('')}</p>`
}

function signaturesHtml(model) {
  return `<div class="signatures">
    <div class="line">Class teacher signature</div>
    <div class="line">Headteacher signature</div>
    <div class="line">Date printed: ${esc(model.printedOn ? formatDateLong(model.printedOn) : '')}</div>
  </div>`
}

function pageFootHtml(model, page, pages) {
  return `<div class="pagefoot"><span>${esc(model.school.name)} — ${esc(model.className)} class register</span><span>Page ${page} of ${pages}</span></div>`
}

const totalHeaders = (model) => ['P', 'A', 'S', 'L', 'E', model.countsMarkedOnly ? 'Days marked' : 'Elig', 'Not marked', '%']

function totalsCells(totals) {
  return `<td>${totals.presentDays}</td><td>${totals.absentDays}</td><td>${totals.sickDays}</td>
    <td>${totals.lateDays}</td><td>${totals.excusedDays}</td><td>${totals.eligibleDays}</td>
    <td>${totals.unmarkedDays}</td><td>${formatPercent(totals.attendancePercentage)}</td>`
}

const EMPTY_MONTH = { key: null, label: 'No register days', weeks: [], days: [] }

/** Wraps page sections in a document. `pageCss` sets the sheet geometry. */
function documentHtml({ title, pageCss, extraCss = '', body }) {
  return `<!doctype html><html><head><meta charset="utf-8" /><title>${esc(title)}</title>
    <style>${pageCss} ${BASE_PRINT_CSS}${extraCss}</style></head><body>${body}</body></html>`
}

/**
 * Every sheet of the official register, in print order: one per month, or more
 * when the class is too big for one sheet. The printed document and the
 * preview both walk this list, so "Page 2 of 3" is always the page it says.
 */
function registerSheets(model) {
  const months = model.months.length ? model.months : [EMPTY_MONTH]
  const sheets = months.flatMap((month) => learnerSheets(model.learners).map((part) => ({ month, ...part })))
  return sheets.map((sheet, i) => ({
    ...sheet, page: i + 1, pages: sheets.length, signatures: i === sheets.length - 1,
  }))
}

/**
 * ONE sheet of the official register — the single source of that page's
 * markup, used by both the printed document and the on-screen preview.
 */
function registerMonthPageHtml(model, sheet) {
  const { month, learners, learnersLabel, lastSheet, page, pages, signatures } = sheet
  const headers = totalHeaders(model)
  const monthDays = month.weeks.flatMap((w) => w.days)
  const weekHead = month.weeks.map((w) =>
    `<th colspan="${w.days.length}">Week ${w.weekNumber}</th>`).join('')
  const dayHead = monthDays.map((d) =>
    `<th title="${esc(d.holidayName || '')}">${Number(d.date.slice(8, 10))}</th>`).join('')
  const rows = learners.map(({ learner, position, termTotals }) => {
    const cells = monthDays.map((day) => {
      const eligible = isEligible(learner, day.date, model.termWindow)
      const { text, color } = symbolCell(day.records?.[learner.id], eligible)
      return `<td style="color:${color}">${text}</td>`
    }).join('')
    return `<tr>
          <td>${position}</td>
          <td>${esc(admissionNo(learner))}</td>
          <td class="name">${esc(learner.fullName)}</td>
          ${cells}
          ${totalsCells(termTotals)}
        </tr>`
  }).join('')
  const classTotals = monthDays.map((day) => {
    let attended = 0
    for (const { learner } of model.learners) {
      const s = day.records?.[learner.id]?.status
      if (s === 'present' || s === 'late') attended += 1
    }
    return `<td><b>${attended}</b></td>`
  }).join('')
  return `${sheetTag(learners.length)}
        ${headerHtml(model, `CLASS REGISTER — ${month.label}`, learnersLabel)}
        <table class="reg">
          <thead>
            <tr><th rowspan="2">No.</th><th rowspan="2">Adm No.</th><th rowspan="2" class="name">Learner name</th>${weekHead}<th colspan="${headers.length}">Term totals</th></tr>
            <tr>${dayHead}${headers.map((h) => `<th>${h}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows}
            ${lastSheet ? `<tr><td colspan="3" class="name"><b>Present + late per day</b></td>${classTotals}<td colspan="${headers.length}"></td></tr>` : ''}
          </tbody>
        </table>
        <p class="note">${esc(classPercentageNote(model.termMarking, model.policy))}</p>
        ${legendHtml()}
        ${signatures ? signaturesHtml(model) : ''}
        ${pageFootHtml(model, page, pages)}
      </section>`
}

/** Every sheet of the term attendance summary. */
function summarySheets(model) {
  const sheets = learnerSheets(model.learners)
  return sheets.map((sheet, i) => ({ ...sheet, page: i + 1, pages: sheets.length }))
}

function termSummaryPageHtml(model, { learners, learnersLabel, lastSheet, page, pages }) {
  const rows = learners.map(({ learner, position, totals }) => `<tr>
    <td>${position}</td>
    <td>${esc(admissionNo(learner))}</td>
    <td class="name">${esc(learner.fullName)}</td>
    <td>${esc(learner.gender || '')}</td>
    <td>${totals.eligibleDays}</td>
    <td>${totals.presentDays}</td>
    <td>${totals.absentDays}</td>
    <td>${totals.sickDays}</td>
    <td>${totals.lateDays}</td>
    <td>${totals.excusedDays}</td>
    <td>${totals.unmarkedDays}</td>
    <td><b>${formatPercent(totals.attendancePercentage)}</b></td>
  </tr>`).join('')
  const s = model.summary
  return `${sheetTag(learners.length)}
    ${headerHtml(model, model.summaryTitle, learnersLabel)}
    <table class="reg">
      <thead><tr>
        <th>No.</th><th>Adm No.</th><th class="name">Learner name</th><th>Gender</th>
        <th>${model.countsMarkedOnly ? 'Days marked' : 'Eligible days'}</th><th>Present</th><th>Absent</th><th>Sick</th><th>Late</th><th>Excused</th><th>Days not marked</th><th>Attendance %</th>
      </tr></thead>
      <tbody>${rows}
        ${lastSheet ? `<tr><td colspan="4" class="name"><b>CLASS TOTALS</b></td>
          <td><b>${s.possibleAttendance}</b></td>
          <td colspan="6" class="name">Actual attendance: <b>${s.actualAttendance}</b> · Absences: <b>${s.totalAbsences}</b> · Sick days: <b>${s.totalSickDays}</b></td>
          <td><b>${formatPercent(s.averageAttendancePercentage)}</b></td></tr>` : ''}
      </tbody>
    </table>
    <p class="note">${esc(classPercentageNote(s.marking, model.policy))}</p>
    ${legendHtml()}
    ${lastSheet ? signaturesHtml(model) : ''}
    ${pageFootHtml(model, page, pages)}
  </section>`
}

const SUMMARY_CSS = `
      .page:not(.dense) table.reg th, .page:not(.dense) table.reg td { font-size: 11px; padding: 3px 6px; }
    `

/**
 * Official class register — A4 landscape, ONE PAGE PER MONTH so a long term
 * stays readable (more when the class needs more than one sheet);
 * learner-identification columns and date headers repeat on every page. Month
 * pages show the month's marks + whole-term totals.
 */
export function buildOfficialRegisterHtml(model) {
  return documentHtml({
    title: `Class register — ${model.className}`,
    pageCss: '@page { size: A4 landscape; margin: 8mm; }',
    body: registerSheets(model).map((sheet) => registerMonthPageHtml(model, sheet)).join(''),
  })
}

/** Term attendance summary — A4 landscape, one learner per row, all totals. */
export function buildTermSummaryHtml(model) {
  return documentHtml({
    title: `Term attendance summary — ${model.className}`,
    pageCss: '@page { size: A4 landscape; margin: 10mm; }',
    extraCss: SUMMARY_CSS,
    body: summarySheets(model).map((sheet) => termSummaryPageHtml(model, sheet)).join(''),
  })
}

// ── on-screen paper preview ─────────────────────────────────────

const MM_TO_PX = 96 / 25.4
const A4_LONG_MM = 297
const A4_SHORT_MM = 210

/** A4 sheet dimensions in mm and CSS px (96dpi) for a given orientation. */
export function paperGeometry(orientation = 'landscape') {
  const widthMm = orientation === 'portrait' ? A4_SHORT_MM : A4_LONG_MM
  const heightMm = orientation === 'portrait' ? A4_LONG_MM : A4_SHORT_MM
  return {
    orientation,
    widthMm,
    heightMm,
    widthPx: Math.round(widthMm * MM_TO_PX),
    heightPx: Math.round(heightMm * MM_TO_PX),
  }
}

/**
 * Sheet CSS for the preview. A `@page` box means nothing on screen, so its
 * margin is folded into the sheet padding (and the footer offsets) to
 * reproduce the printed content box exactly. The sheet keeps its A4 width and
 * grows downwards; a guide line is drawn every sheet-height so a class that
 * spills onto a second physical page shows where the break falls instead of
 * silently hiding the learners past the fold.
 */
function previewSheetCss(geo, marginMm, { insetY = 24, insetX = 28 } = {}) {
  return `
  html { background: transparent; }
  body { width: ${geo.widthMm}mm; }
  .page {
    width: ${geo.widthMm}mm;
    min-height: ${geo.heightMm}mm;
    padding: calc(${marginMm}mm + ${insetY}px) calc(${marginMm}mm + ${insetX}px);
    background-color: #fff;
    background-image: repeating-linear-gradient(to bottom, transparent 0, transparent calc(${geo.heightMm}mm - 2px), #94a3b8 calc(${geo.heightMm}mm - 2px), #94a3b8 ${geo.heightMm}mm);
    page-break-after: auto;
  }
  .pagefoot { bottom: calc(${marginMm}mm + 10px); left: calc(${marginMm}mm + ${insetX}px); right: calc(${marginMm}mm + ${insetX}px); }
`
}

export const PREVIEW_DOCUMENTS = [
  { key: 'register', label: 'Class register' },
  { key: 'summary', label: 'Term attendance summary' },
]

/**
 * A register document laid out for the screen, on sheets of its own size.
 *
 * `doc` picks the document ('register' | 'summary'). `pageIndex` shows that
 * one page of it. For the register, `monthKey` shows a month instead: every
 * sheet it takes, one under the other (the first month when unknown).
 * Returns the sheet geometry and which pages these are, so the caller can say
 * "Page 2 of 3" without re-deriving anything the builder already knows.
 */
export function buildPaperPreview(model, { doc = 'register', monthKey = null, pageIndex = null } = {}) {
  const geo = paperGeometry('landscape')
  const summary = doc === 'summary'
  const all = summary ? summarySheets(model) : registerSheets(model)
  let shown
  if (pageIndex != null) shown = [all[Math.max(0, Math.min(pageIndex, all.length - 1))]]
  else if (summary) shown = all
  else {
    shown = all.filter((sheet) => sheet.month.key === monthKey)
    if (!shown.length) shown = all.filter((sheet) => sheet.month.key === all[0].month.key)
  }
  const month = summary ? null : shown[0].month
  return {
    doc,
    html: documentHtml({
      title: `${summary ? 'Term attendance summary' : 'Class register'} — ${model.className}`,
      pageCss: previewSheetCss(geo, summary ? 10 : 8),
      extraCss: summary ? SUMMARY_CSS : '',
      body: shown.map((sheet) => (
        summary ? termSummaryPageHtml(model, sheet) : registerMonthPageHtml(model, sheet)
      )).join(''),
    }),
    geometry: geo,
    page: shown[0].page,
    lastPage: shown[shown.length - 1].page,
    pages: all.length,
    monthKey: month ? month.key : null,
    label: month ? month.label : 'Term attendance summary',
  }
}

/** Individual learner report — A4 portrait: info, monthly breakdown, trend, comment. */
export function buildLearnerReportHtml(model, learnerId, { comment = '' } = {}) {
  const row = model.learners.find((l) => l.learner.id === learnerId)
  if (!row) return null
  const { learner, totals } = row
  const monthly = model.months.map((month) => {
    const monthTotals = computeLearnerTotals({
      learner,
      days: month.days,
      term: model.termWindow,
      policy: model.policy,
    })
    return { key: month.key, label: month.label, totals: monthTotals }
  })
  const monthRows = monthly.map((m) => `<tr>
    <td class="name">${esc(m.label)}</td>
    <td>${m.totals.eligibleDays}</td><td>${m.totals.presentDays}</td><td>${m.totals.absentDays}</td>
    <td>${m.totals.sickDays}</td><td>${m.totals.lateDays}</td><td>${m.totals.excusedDays}</td>
    <td>${m.totals.unmarkedDays}</td>
    <td>${formatPercent(m.totals.attendancePercentage)}</td>
  </tr>`).join('')
  const trend = monthly.map((m) => {
    const pct = m.totals.attendancePercentage
    return `<div style="display:inline-block;width:52px;text-align:center;margin-right:8px;">
      <div style="font-size:9px;">${pct == null ? '—' : formatPercent(pct)}</div>
      <div style="height:${Math.max(3, (pct || 0) * 0.6)}px;background:#2563eb;border-radius:2px 2px 0 0;"></div>
      <div style="font-size:9px;border-top:1px solid #111827;">${esc(monthLabel(m.key))}</div>
    </div>`
  }).join('')
  return `<!doctype html><html><head><meta charset="utf-8" /><title>Attendance report — ${esc(learner.fullName)}</title>
    <style>@page { size: A4 portrait; margin: 14mm; } ${BASE_PRINT_CSS}
      table.reg th, table.reg td { font-size: 11px; padding: 3px 6px; }
      .block { margin-bottom: 14px; }
    </style></head><body><section class="page">
    ${headerHtml(model, 'LEARNER ATTENDANCE REPORT')}
    <div class="block meta">
      <span><b>Learner:</b> ${esc(learner.fullName)}</span>
      <span><b>Admission no.:</b> ${esc(admissionNo(learner) || '—')}</span>
      <span><b>Gender:</b> ${esc(learner.gender || '—')}</span>
    </div>
    <div class="block">
      <table class="reg">
        <thead><tr><th class="name">Month</th><th>${model.countsMarkedOnly ? 'Days marked' : 'Eligible'}</th><th>Present</th><th>Absent</th><th>Sick</th><th>Late</th><th>Excused</th><th>Not marked</th><th>%</th></tr></thead>
        <tbody>${monthRows}
          <tr><td class="name"><b>Term total</b></td>
            <td><b>${totals.eligibleDays}</b></td><td><b>${totals.presentDays}</b></td><td><b>${totals.absentDays}</b></td>
            <td><b>${totals.sickDays}</b></td><td><b>${totals.lateDays}</b></td><td><b>${totals.excusedDays}</b></td>
            <td><b>${totals.unmarkedDays}</b></td>
            <td><b>${formatPercent(totals.attendancePercentage)}</b></td></tr>
        </tbody>
      </table>
      <p class="note">${esc(learnerPercentageNote(totals.unmarkedDays, model.policy))}</p>
    </div>
    <div class="block"><b style="font-size:11px;">Attendance trend</b><div style="margin-top:6px;">${trend}</div></div>
    <div class="block" style="font-size:11px;"><b>Teacher comment</b><div style="border:1px solid #6b7280;min-height:60px;padding:6px;margin-top:4px;">${esc(comment)}</div></div>
    ${signaturesHtml(model)}
    ${pageFootHtml(model, 1, 1)}
  </section></body></html>`
}

/**
 * The learner report laid out for the screen: the same document that prints,
 * on an A4 portrait sheet. The preview sheet rules are appended after the
 * print rules, so they win on screen and the `@page` box is simply ignored.
 * Returns null when the learner is not in the model.
 */
export function buildLearnerReportPreview(model, learnerId, { comment = '' } = {}) {
  const html = buildLearnerReportHtml(model, learnerId, { comment })
  if (!html) return null
  const geo = paperGeometry('portrait')
  return {
    doc: 'learner',
    // No extra inset: the report's signature row is sized to the printed
    // content box (A4 less the 14mm margins) and must have exactly that here.
    html: html.replace('</style>', `${previewSheetCss(geo, 14, { insetY: 0, insetX: 0 })}</style>`),
    geometry: geo,
    page: 1,
    pages: 1,
    monthKey: null,
    label: 'Learner attendance report',
  }
}

// ── tabular exports (CSV / Excel share these rows) ───────────────

const percentCell = (value) => (value == null ? '' : Math.round(value * 10) / 10)

/** The totals columns; `suffix` says which dates they cover when it matters. */
function totalsColumns(model, totals, suffix = '') {
  const label = (name) => (suffix ? `${name} (${suffix})` : name)
  return {
    [label('Present')]: totals.presentDays,
    [label('Absent')]: totals.absentDays,
    [label('Sick')]: totals.sickDays,
    [label('Late')]: totals.lateDays,
    [label('Excused')]: totals.excusedDays,
    [label(model.countsMarkedOnly ? 'Days Marked' : 'Eligible Days')]: totals.eligibleDays,
    [label('Days Not Marked')]: totals.unmarkedDays,
    [label('Attendance %')]: percentCell(totals.attendancePercentage),
  }
}

/**
 * Register matrix: one row per learner, one column per date + totals. A sheet
 * of one month carries that month's totals AND the term's, each saying which it
 * is, because the PDF of the same month prints the term's.
 */
export function registerMatrixRows(model) {
  return model.learners.map(({ learner, position, totals, termTotals }) => {
    const row = {
      'No.': position,
      'Admission No.': admissionNo(learner),
      'Learner Name': learner.fullName,
      Gender: learner.gender || '',
    }
    for (const day of model.days) {
      const eligible = isEligible(learner, day.date, model.termWindow)
      row[day.date] = eligible ? (day.records?.[learner.id]?.status
        ? ATTENDANCE_STATUSES[day.records[learner.id].status].symbol
        : '') : '–'
    }
    return model.rangeName
      ? { ...row, ...totalsColumns(model, totals, model.rangeName), ...totalsColumns(model, termTotals, 'term so far') }
      : { ...row, ...totalsColumns(model, totals) }
  })
}

/** One row per learner, totals only (the term summary sheet). */
export function termSummaryRows(model) {
  return model.learners.map(({ learner, position, totals }) => ({
    'No.': position,
    'Admission No.': admissionNo(learner),
    'Learner Name': learner.fullName,
    Gender: learner.gender || '',
    ...totalsColumns(model, totals, model.rangeName || ''),
  }))
}

// ── browser-only download/print helpers ─────────────────────────

/**
 * Print via a dedicated window (never the app screen).
 *
 * NOTE: must NOT pass `noopener`/`noreferrer` in the features string — either
 * one makes `window.open` open the window but return `null`, severing the
 * handle the register is written into, so the teacher gets a blank tab and a
 * "pop-ups blocked" error they cannot fix by allowing pop-ups. Enforced by
 * scripts/test-pdf-export-window.test.js.
 */
export function printAttendanceHtml(html) {
  const win = window.open('', '_blank', 'width=1100,height=800')
  if (!win) throw new Error('The print window was blocked. Allow pop-ups and try again.')
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  // Give the window a beat to lay out before the dialog opens.
  setTimeout(() => { try { win.print() } catch { /* window closed */ } }, 400)
}

export async function downloadAttendancePdf(html, filename, { orientation = 'landscape' } = {}) {
  const { downloadHtmlAsPdf } = await import('../../../utils/htmlToPdf.js')
  return downloadHtmlAsPdf(html, filename, {
    orientation,
    onFallback: () => printAttendanceHtml(html),
  })
}

export async function downloadAttendanceCsv(rows, filename) {
  const { downloadCSV } = await import('../../../utils/csvExport.js')
  return downloadCSV(filename, rows)
}

/**
 * Minimal .xlsx: one worksheet built as OOXML and zipped with jszip (already
 * in the tree via the roster importer) — same approach as classTimetableToXlsx.
 */
export async function downloadAttendanceXlsx(rows, filename, sheetName = 'Attendance') {
  if (!rows.length) throw new Error('Nothing to export.')
  const { default: JSZip } = await import('jszip')
  const headers = Object.keys(rows[0])
  const escXml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const cellXml = (value, ref) => {
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escXml(value)}</t></is></c>`
  }
  const colLetter = (i) => {
    let n = i + 1
    let s = ''
    while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26) }
    return s
  }
  const rowXml = (values, rowIndex) =>
    `<row r="${rowIndex}">${values.map((v, c) => cellXml(v, `${colLetter(c)}${rowIndex}`)).join('')}</row>`
  const sheetRows = [rowXml(headers, 1), ...rows.map((r, i) => rowXml(headers.map((h) => r[h]), i + 2))].join('')
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`
  const zip = new JSZip()
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`)
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`)
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${escXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`)
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`)
  zip.file('xl/worksheets/sheet1.xml', sheet)
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const { saveBlob } = await import('../../../utils/saveBlob.js')
  return saveBlob(blob, filename)
}
