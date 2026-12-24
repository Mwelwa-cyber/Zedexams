/**
 * Reports tab — export a Class Register record as the documents schools keep:
 * an Excel mark schedule, a Word mark schedule, or per-learner report cards.
 *
 * Reuses the existing exporters (markScheduleToXlsx / markScheduleToDocx /
 * reportCardsToDocx) by adapting a record into the `schedule` artifact they
 * expect. buildSchedule() (markSchedule.js) supplies totals, dense-ranked
 * positions and teacher-voice comments, so the cards carry comments too.
 */

import { useEffect, useMemo, useState } from 'react'
import { listRecords } from '../../../utils/classRecords'
import { recordsInView, registerPeriod } from '../lib/registerPeriod'
import { computeRecord } from '../../../utils/classRecordMath'
import { recordToSchedule } from '../lib/classRecordExport'
import { downloadMarkScheduleXlsx } from '../../../engines/export-engine/markScheduleToXlsx'
import { useAuth } from '../../../contexts/AuthContext'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'
import { downloadMarkScheduleDocx } from '../../../engines/export-engine/markScheduleToDocx'
import { downloadReportCardsDocx } from '../../../engines/export-engine/reportCardsToDocx'
import { useToast } from '../../../shared/components/Toast'
import Button from '../../../shared/components/Button'
import Skeleton from '../../../shared/components/Skeleton'
import { LoadFailed, StillLoading } from './LoadState'
import TermPeriodFilter from './TermPeriodFilter'

const KIND_LABELS = {
  assessment: 'Test or exam',
  mark_schedule: 'Mark schedule',
  sba: 'SBA',
  sba_final: 'SBA final',
}

function safeName(s) {
  return String(s || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'class'
}

/**
 * Worked out from the marks, not read from the record: figures stored before
 * absent learners were left out count them as 0.
 */
function recordLine(rec) {
  const { stats } = computeRecord({ snapshot: rec.rosterSnapshot, columns: rec.columns, marks: rec.marks })
  const learners = `${stats.enrolled} learner${stats.enrolled === 1 ? '' : 's'}`
  if (!stats.count) return `${learners} · not marked yet`
  const who = stats.count < stats.enrolled ? `${stats.count} of ${stats.enrolled} have marks` : learners
  return `${who} · avg ${stats.classAverage}%`
}

export default function ReportsTab({ register }) {
  const { userProfile, isAdmin } = useAuth()
  const classId = register.id
  const toast = useToast()
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const [viewPeriod, setViewPeriod] = useState('current')

  const currentPeriod = registerPeriod(register)
  const visibleRecords = useMemo(
    () => recordsInView(records, viewPeriod, register),
    [records, viewPeriod, register],
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(false)
    listRecords(classId)
      .then((recs) => { if (!cancelled) setRecords(recs) })
      .catch((err) => { console.warn('[ReportsTab] load failed', err); if (!cancelled) setLoadError(true) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [classId, attempt])

  async function run(record, kind) {
    // Downloads are for trial, Pro and Max teachers (teacherDownloads.js).
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'register' })) return
    setBusyId(`${record.id}:${kind}`)
    try {
      const schedule = recordToSchedule(record, register)
      const base = `${safeName(register.className)}-${safeName(record.title)}`
      if (kind === 'xlsx') await downloadMarkScheduleXlsx(schedule, `${base}.xlsx`)
      else if (kind === 'docx') await downloadMarkScheduleDocx(schedule, `${base}.docx`)
      else if (kind === 'cards') await downloadReportCardsDocx(schedule, `${base}-report-cards.docx`)
    } catch (err) {
      console.warn('[ReportsTab] export failed', err)
      toast.error(`Export failed: ${err.message || 'unexpected error'}`)
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <StillLoading><Skeleton className="h-24 rounded-radius-md" /></StillLoading>

  if (loadError) return <LoadFailed title="Couldn’t load the records" onRetry={() => setAttempt((n) => n + 1)} />

  if (records.length === 0) {
    return (
      <div className="theme-card border theme-border rounded-radius-md p-8 text-center">
        <div className="text-4xl mb-2">📄</div>
        <p className="theme-text font-black">Nothing to report yet</p>
        <p className="theme-text-muted text-sm mt-1">
          Create a mark schedule and enter marks — then export it here as Excel, Word, or report cards.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="theme-text-muted text-sm">Export any record as the documents your school keeps.</p>
        <TermPeriodFilter records={records} value={viewPeriod} onChange={setViewPeriod} currentPeriod={currentPeriod} />
      </div>
      {visibleRecords.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-md p-6 text-center theme-text-muted text-sm">
          Nothing for the selected term. Switch the view to “All terms” to see other periods.
        </div>
      ) : (
      <ul className="space-y-2">
        {visibleRecords.map((rec) => (
          <li key={rec.id} className="theme-card border theme-border rounded-radius-md p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="theme-text font-black text-sm break-words">{rec.title}</p>
                <p className="theme-text-muted text-xs mt-0.5">
                  {KIND_LABELS[rec.type] || 'Class record'} · {recordLine(rec)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" loading={busyId === `${rec.id}:xlsx`} onClick={() => run(rec, 'xlsx')}>Excel</Button>
                <Button size="sm" variant="secondary" loading={busyId === `${rec.id}:docx`} onClick={() => run(rec, 'docx')}>Word</Button>
                <Button size="sm" variant="ghost" loading={busyId === `${rec.id}:cards`} onClick={() => run(rec, 'cards')}>Report cards</Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      )}
    </div>
  )
}
