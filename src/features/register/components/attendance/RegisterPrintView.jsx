/**
 * RegisterPrintView — the Print & Export panel.
 *
 * One question first — "What do you need?" — because a teacher arrives here
 * wanting a thing, not a format:
 *
 *   Monthly register — the official sheet, month by month
 *   Term summary     — totals and rates for every learner
 *   One learner      — a report to send home to a parent
 *
 * Then the dates, one main button (Download PDF), and the sheet itself on the
 * right, exactly as it will print. Every artefact is built from the shared
 * export model, so printed totals always equal the on-screen totals.
 *
 * Nothing that could be exported before was taken away: Print, PDF, Excel and
 * CSV for the register; Print, PDF, Word, Excel and CSV for the summary;
 * Print, PDF and Word for a learner, with the teacher's comment.
 */

import { useEffect, useMemo, useState } from 'react'
import useRegisterExportModel from '../../hooks/useRegisterExportModel'
import {
  buildOfficialRegisterHtml,
  buildTermSummaryHtml,
  buildLearnerReportHtml,
  buildPaperPreview,
  buildLearnerReportPreview,
  printAttendanceHtml,
  downloadAttendancePdf,
  downloadAttendanceCsv,
  downloadAttendanceXlsx,
  registerMatrixRows,
  termSummaryRows,
} from '../../lib/attendanceExportService'
import { printSavesPdf } from '../../../../utils/printDocument'
import { defaultExportMonthKey, exportDatesLabel, exportFileName } from '../../lib/registerExportNames'
import { groupDaysByMonth } from '../../../../utils/attendanceCalendarResolver'
import { formatPercent } from '../../../../utils/attendanceCalculator'
import { classPercentageNote, learnerMarkingText } from '../../../../utils/attendanceMarkingText'
import { useToast } from '../../../../shared/components/Toast'
import Button from '../../../../shared/components/Button'
import PaperSheetFrame from './PaperSheetFrame'
import { useAuth } from '../../../../contexts/AuthContext'
import { requireTeacherDownload } from '../../../../engines/payment-engine/teacherDownloads'

const DOCUMENTS = [
  { id: 'month', label: 'Monthly register', hint: 'The official sheet, month by month' },
  { id: 'term', label: 'Term summary', hint: 'Totals and rates for every learner' },
  { id: 'learner', label: 'One learner', hint: 'A report to send home to a parent' },
]

export default function RegisterPrintView({ registerHook, register, uid, teacherName, policy, fallbackSchoolName = '' }) {
  const { userProfile, isAdmin } = useAuth()
  const { roster, daysWithRecords, termInfo, todayIso } = registerHook
  const toast = useToast()

  const months = useMemo(() => groupDaysByMonth(daysWithRecords), [daysWithRecords])

  const [doc, setDoc] = useState('month')
  // Each document remembers its own dates: the register is a month at a time,
  // the summary is the whole term, and switching between them must not carry
  // one's choice into the other.
  const [monthRange, setMonthRange] = useState(() => defaultExportMonthKey(months, todayIso))
  const [termRange, setTermRange] = useState('term')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [busy, setBusy] = useState(null)

  const sortedRoster = useMemo(
    () => [...roster].sort((a, b) => (a.order || 0) - (b.order || 0)),
    [roster],
  )
  const [learnerId, setLearnerId] = useState('')
  const [comment, setComment] = useState('')
  const pickedLearnerId = learnerId || sortedRoster[0]?.id || ''

  // The month list can arrive after the first render (the term loads); settle
  // the default once it does, unless the teacher has already chosen.
  const [monthTouched, setMonthTouched] = useState(false)
  useEffect(() => {
    if (monthTouched) return
    setMonthRange(defaultExportMonthKey(months, todayIso))
  }, [months, todayIso, monthTouched])

  const rangeMode = doc === 'month' ? monthRange : doc === 'term' ? termRange : 'term'
  const setRangeMode = (value) => {
    setPageIndex(0)
    if (doc === 'month') { setMonthTouched(true); setMonthRange(value) } else setTermRange(value)
  }

  const range = useMemo(() => {
    if (rangeMode === 'term') return null
    if (rangeMode === 'custom') {
      return { from: customFrom || undefined, to: customTo || undefined }
    }
    const month = months.find((m) => m.key === rangeMode)
    if (!month) return null
    return { from: month.days[0].date, to: month.days[month.days.length - 1].date }
  }, [rangeMode, customFrom, customTo, months])

  const { model } = useRegisterExportModel({
    registerHook, register, uid, teacherName, policy, range, fallbackSchoolName,
  })

  const noData = model.days.length === 0
  const learnerRow = model.learners.find((l) => l.learner.id === pickedLearnerId)

  // ── what the dates are called, for the file name and the preview line ──
  const termName = [model.termLabel || termInfo?.termLabel, model.academicYear].filter(Boolean).join(' ') || 'Term'
  const datesLabel = exportDatesLabel({ rangeMode, months, days: model.days, termName })

  const className = register.className || 'Class'
  const stem = doc === 'month'
    ? `${className} Register, ${datesLabel}`
    : doc === 'term'
      ? `${className} Term summary, ${datesLabel}`
      : `${learnerRow?.learner.fullName || 'Learner'} attendance, ${className}, ${termName}`
  const fileName = (ext) => exportFileName(stem, ext)

  // ── the sheet on the right ──
  // One printed page at a time; the builder knows how many there are.
  const sheet = useMemo(() => (
    doc === 'learner'
      ? buildLearnerReportPreview(model, pickedLearnerId, { comment })
      : buildPaperPreview(model, { doc: doc === 'term' ? 'summary' : 'register', pageIndex })
  ), [doc, model, pickedLearnerId, comment, pageIndex])
  const pageCount = (doc !== 'learner' && sheet?.pages) || 1
  const safePage = Math.min(pageIndex, pageCount - 1)

  async function run(key, fn) {
    // Every PDF, Word, Excel, CSV and print here is a download, which is for
    // trial, Pro and Max teachers (teacherDownloads.js).
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'register' })) return
    setBusy(key)
    try {
      await fn()
    } catch (err) {
      toast.error(err.message || 'Export failed — try again.')
    } finally {
      setBusy(null)
    }
  }

  // ── what each document can be turned into ──
  const html = () => (
    doc === 'month' ? buildOfficialRegisterHtml(model)
      : doc === 'term' ? buildTermSummaryHtml(model)
        : buildLearnerReportHtml(model, pickedLearnerId, { comment })
  )
  const orientation = doc === 'learner' ? 'portrait' : 'landscape'
  const downloadPdf = () => downloadAttendancePdf(html(), fileName('pdf'), { orientation })
  const print = () => printAttendanceHtml(html())
  const downloadWord = doc === 'term'
    ? async () => {
      const { downloadTermSummaryDocx } = await import('../../../../engines/export-engine/attendanceToDocx')
      await downloadTermSummaryDocx(model, fileName('docx'))
    }
    : doc === 'learner'
      ? async () => {
        const { downloadLearnerReportDocx } = await import('../../../../engines/export-engine/attendanceToDocx')
        await downloadLearnerReportDocx(model, pickedLearnerId, fileName('docx'), { comment })
      }
      : null
  const rows = () => (doc === 'month' ? registerMatrixRows(model) : termSummaryRows(model))
  const hasSheets = doc !== 'learner'
  const blocked = busy !== null || (doc === 'learner' && !learnerRow)

  const labelCls = 'block text-sm font-bold theme-text mb-1.5'
  const fieldCls = 'w-full rounded-radius-md border theme-border theme-card theme-text px-3 py-2.5 text-sm font-bold min-h-[44px]'
  const dateCls = 'flex-1 min-w-[130px] rounded-radius-md border theme-border theme-card theme-text px-2.5 py-2 text-sm min-h-[44px]'
  const pageBtnCls = 'w-11 h-11 grid place-items-center rounded-radius-sm bg-white text-slate-800 font-black disabled:opacity-40'

  return (
    // minmax(0, …) on every track: the sheet on the right has a fixed paper
    // width before it is scaled, and must never be what sizes the column.
    <div className="grid gap-4 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
      {/* ── what to print ── */}
      <section aria-label="What to print" className="min-w-0 theme-card border theme-border rounded-radius-lg p-4 sm:p-5 space-y-4">
        <h2 className="theme-text font-display font-black text-lg">What do you need?</h2>

        <div role="radiogroup" aria-label="Document" className="space-y-2">
          {DOCUMENTS.map((d) => {
            const on = doc === d.id
            return (
              <button key={d.id} type="button" role="radio" aria-checked={on}
                onClick={() => { setDoc(d.id); setPageIndex(0) }}
                className={`w-full text-left rounded-radius-md border px-3.5 py-3 min-h-[56px] ${
                  on ? 'theme-accent-bg border-current theme-accent-text' : 'theme-card theme-border'
                }`}>
                <span className="block theme-text text-sm font-black">{d.label}</span>
                <span className="block theme-text-muted text-xs mt-0.5">{d.hint}</span>
              </button>
            )
          })}
        </div>

        {doc === 'learner' ? (
          <>
            <div>
              <label className={labelCls} htmlFor="export-learner">Learner</label>
              <select id="export-learner" value={pickedLearnerId} onChange={(e) => setLearnerId(e.target.value)}
                className={fieldCls} disabled={!sortedRoster.length}>
                {sortedRoster.length === 0 && <option value="">No learners on the Class List yet</option>}
                {sortedRoster.map((l) => (
                  <option key={l.id} value={l.id}>{l.fullName}{l.admissionNumber ? ` (${l.admissionNumber})` : ''}</option>
                ))}
              </select>
              {learnerRow && (
                <p className="theme-text-muted text-xs mt-1.5">
                  Term so far: <b className="theme-text">{learnerRow.totals.presentDays + learnerRow.totals.lateDays}</b> of{' '}
                  <b className="theme-text">{learnerRow.totals.eligibleDays}</b> {model.countsMarkedOnly ? 'marked days' : 'days'} attended ·{' '}
                  <b className="theme-text">{formatPercent(learnerRow.totals.attendancePercentage)}</b>.{' '}
                  {learnerMarkingText(learnerRow.totals.unmarkedDays)}
                </p>
              )}
            </div>
            <div>
              <label className={labelCls} htmlFor="export-comment">Teacher comment (optional)</label>
              <textarea id="export-comment" value={comment} onChange={(e) => setComment(e.target.value)}
                rows={3} maxLength={500}
                className="w-full rounded-radius-md border theme-border theme-card theme-text px-3 py-2.5 text-sm" />
            </div>
          </>
        ) : (
          <div>
            <label className={labelCls} htmlFor="export-range">{doc === 'month' ? 'Month' : 'Dates'}</label>
            <select id="export-range" value={rangeMode} onChange={(e) => setRangeMode(e.target.value)} className={fieldCls}>
              {doc === 'term' && <option value="term">Whole term</option>}
              {months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              {doc === 'month' && <option value="term">Whole term, month by month</option>}
              <option value="custom">Choose dates</option>
            </select>
            {rangeMode === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <input type="date" value={customFrom} onChange={(e) => { setCustomFrom(e.target.value); setPageIndex(0) }}
                  aria-label="Range start" className={dateCls} />
                <span className="theme-text-muted text-sm">to</span>
                <input type="date" value={customTo} onChange={(e) => { setCustomTo(e.target.value); setPageIndex(0) }}
                  aria-label="Range end" className={dateCls} />
              </div>
            )}
            <p className="theme-text-muted text-xs mt-1.5">
              {model.days.length} register day{model.days.length === 1 ? '' : 's'} in these dates
            </p>
            {!noData && (
              <p className="theme-text-muted text-xs mt-1.5">
                {classPercentageNote(doc === 'term' ? model.summary.marking : model.termMarking, model.policy)}
              </p>
            )}
          </div>
        )}

        <p className="theme-text-muted text-xs">
          Paper: <span className="theme-text font-bold">A4, {orientation}</span>
        </p>

        {noData && (
          <p className="rounded-radius-md border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold px-3 py-2">
            No marked register days in these dates yet, so the sheet will be empty until attendance is recorded.
          </p>
        )}

        <div className="border-t theme-border pt-4 space-y-2">
          <Button type="button" className="w-full justify-center min-h-[48px]"
            loading={busy === 'pdf'} disabled={blocked} onClick={() => run('pdf', downloadPdf)}>
            Download PDF
          </Button>
          <div className="flex gap-2">
            {downloadWord && (
              <Button type="button" variant="secondary" className="flex-1 justify-center min-h-[44px]"
                loading={busy === 'docx'} disabled={blocked} onClick={() => run('docx', downloadWord)}>
                Word file
              </Button>
            )}
            {/* The Android app cannot print; its Download PDF is the same sheet. */}
            {!printSavesPdf() && (
              <Button type="button" variant="secondary" className="flex-1 justify-center min-h-[44px]"
                loading={busy === 'print'} disabled={blocked} onClick={() => run('print', print)}>
                Print
              </Button>
            )}
          </div>
          {hasSheets && (
            <div className="flex items-center gap-1">
              <span className="theme-text-muted text-xs font-bold mr-1">Also as</span>
              <Button type="button" size="sm" variant="ghost" className="max-sm:min-h-[44px]"
                loading={busy === 'xlsx'} disabled={blocked}
                onClick={() => run('xlsx', () => downloadAttendanceXlsx(rows(), fileName('xlsx'), doc === 'month' ? 'Register' : 'Summary'))}>
                Excel
              </Button>
              <Button type="button" size="sm" variant="ghost" className="max-sm:min-h-[44px]"
                loading={busy === 'csv'} disabled={blocked}
                onClick={() => run('csv', () => downloadAttendanceCsv(rows(), fileName('csv')))}>
                CSV
              </Button>
            </div>
          )}
          <p className="theme-text-muted text-xs break-words">File name: {fileName('pdf')}</p>
        </div>
      </section>

      {/* ── the sheet, as it will print ── */}
      <section aria-label="Preview" className="min-w-0 rounded-radius-lg bg-slate-200 p-3 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2 min-h-[44px]">
          <p className="text-slate-700 text-xs font-bold flex-1">
            Preview · page {safePage + 1} of {pageCount}
            {doc === 'month' && sheet?.label ? ` · ${sheet.label}` : ''}
          </p>
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setPageIndex(Math.max(0, safePage - 1))} disabled={safePage === 0}
                aria-label="Previous page" className={pageBtnCls}>‹</button>
              <button type="button" onClick={() => setPageIndex(Math.min(pageCount - 1, safePage + 1))}
                disabled={safePage >= pageCount - 1}
                aria-label="Next page" className={pageBtnCls}>›</button>
            </div>
          )}
        </div>
        <PaperSheetFrame sheet={sheet} title="Print preview" />
        <p className="text-slate-600 text-xs">
          This is the sheet itself. A grey line marks where a second sheet of paper starts.
        </p>
      </section>
    </div>
  )
}
