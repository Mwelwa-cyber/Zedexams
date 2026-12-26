/**
 * ClassRecordsPanel — shared list/create/open/delete shell for Class Register
 * marking records, used by the Mark Schedules, SBA and Assessment Results tabs.
 *
 * Loads the live roster (for snapshotting at create) and the class's records of
 * one `type`, lists them, and opens MarkEntryGrid for marking. The create form
 * is supplied per-tab via the `renderCreate` render prop, since each record
 * type collects different metadata.
 */

import { useEffect, useMemo, useState } from 'react'
import { listRoster } from '../../../utils/classRoster'
import { listRecords, getRecord, deleteRecord } from '../../../utils/classRecords'
import { recordsInView, registerPeriod } from '../lib/registerPeriod'
import { useToast } from '../../../shared/components/Toast'
import ActionMenu from '../../../shared/components/ActionMenu'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import Skeleton from '../../../shared/components/Skeleton'
import { useAuth } from '../../../contexts/AuthContext'
import { MoreVertical } from '../../../shared/icons/classListIcons'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { useConfirmDiscard } from './registerUnsavedGuard'
import { computeRecord } from '../../../utils/classRecordMath'
import { markDraftKey, writeMarkDraft } from '../lib/markDraft'
import MarkEntryGrid from './MarkEntryGrid'
import ResultsAnalysisView from './ResultsAnalysisView'
import TermPeriodFilter from './TermPeriodFilter'
import { useAbortableRequest } from '../../../hooks/useAbortableRequest.js'

// SBA records turn marks into ECZ figures rather than a test result, so the
// results analysis is offered on tests and mark schedules only.
const ANALYSIS_TYPES = ['assessment', 'mark_schedule']

// Where the grid's Back button goes, in the words of the tab it came from.
const BACK_LABEL = {
  assessment: 'Back to assessment results',
  sba: 'Back to SBA',
  sba_final: 'Back to SBA',
}

/**
 * Worked out again from the marks, not read from the record: figures stored
 * before absent learners were left out count them as 0.
 */
function withFreshStats(rec) {
  const { stats } = computeRecord({ snapshot: rec.rosterSnapshot, columns: rec.columns, marks: rec.marks })
  return { ...rec, stats }
}

export default function ClassRecordsPanel({
  register,
  type,
  newLabel = '+ New record',
  intro = 'Records for this class.',
  emptyIcon = '📊',
  emptyTitle = 'Nothing here yet',
  emptyText = 'Create one — every learner on the class list is added automatically.',
  describeRecord,
  renderCreate,
  // Optional overview drawn above the list; receives the class's records.
  renderSummary = null,
  // SBA records span the whole year, so that tab opts out of term filtering.
  periodScoped = true,
}) {
  const classId = register.id
  const toast = useToast()
  const { currentUser } = useAuth() || {}
  const [roster, setRoster] = useState([])
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [creating, setCreating] = useState(false)
  const [openRecord, setOpenRecord] = useState(null)
  // { record, marks } — marks are the grid's live marks when opened
  // from the grid, so unsaved typing shows in the analysis too.
  const [analysis, setAnalysis] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [viewPeriod, setViewPeriod] = useState('current')

  const currentPeriod = registerPeriod(register)
  const visibleRecords = useMemo(
    () => (periodScoped ? recordsInView(records, viewPeriod, register) : records),
    [records, viewPeriod, register, periodScoped],
  )

  // Switching classes/tabs quickly, or deleting a record right after the
  // tab's own load kicks off, used to fire two unguarded `refresh()` calls
  // that could resolve out of order and leave stale roster/records on
  // screen. `useAbortableRequest` cancels/ignores whichever call is no
  // longer current — only the latest `refresh()` may update state.
  const { run, cancel } = useAbortableRequest({ timeoutMs: 15_000 })

  async function refresh() {
    setLoading(true)
    setLoadError(false)
    const types = Array.isArray(type) ? type : [type]
    const result = await run(() => Promise.all([listRoster(classId), listRecords(classId)]))
    if (result.status === 'success') {
      const [r, all] = result.data
      setRoster(r)
      setRecords(all.filter((rec) => types.includes(rec.type)).map(withFreshStats))
      setLoading(false)
    } else if (result.status === 'error') {
      console.warn('[ClassRecordsPanel] load failed', result.error)
      setLoadError(true)
      setLoading(false)
    }
    // 'stale' / 'aborted' — a newer refresh() (class switch, tab switch, or
    // a delete/save-triggered reload) already owns loading/roster/records.
  }

  // Key on a string so passing `type` as a fresh array literal can't loop.
  const typeKey = Array.isArray(type) ? type.join(',') : type
  useEffect(() => { refresh(); return cancel }, [classId, typeKey]) // eslint-disable-line react-hooks/exhaustive-deps

  async function openGrid(recordId) {
    try {
      const rec = await getRecord(classId, recordId)
      if (rec) setOpenRecord(rec)
    } catch (err) {
      toast.error(`Could not open record: ${err.message || 'unexpected error'}`)
    }
  }

  async function handleDelete() {
    try {
      await deleteRecord(classId, deleteTarget.id)
      writeMarkDraft(markDraftKey(currentUser?.uid, classId, deleteTarget.id), {})
      toast.success('Deleted.')
      refresh()
    } catch (err) {
      toast.error(`Could not delete: ${err.message || 'unexpected error'}`)
    } finally {
      setDeleteTarget(null)
    }
  }

  function defaultDescribe(rec) {
    const { count = 0, enrolled = 0 } = rec.stats || {}
    const learners = count && count < enrolled ? `${count} of ${enrolled} learners have marks` : `${enrolled} learners`
    return learners
      + ` · ${(rec.columns?.length || 0)} column${rec.columns?.length === 1 ? '' : 's'}`
      + (count ? ` · avg ${rec.stats.classAverage}% · pass ${rec.stats.passRate}%` : ' · not marked yet')
  }

  async function openAnalysis(recordId) {
    try {
      const rec = await getRecord(classId, recordId)
      if (rec) setAnalysis({ record: rec, marks: null })
    } catch (err) {
      toast.error(`Could not open the analysis: ${err.message || 'unexpected error'}`)
    }
  }

  // The phone's Back closes what is open here, one step at a time, instead of
  // leaving the class. Marks not saved yet are asked about first.
  const leaveUnsaved = useConfirmDiscard()
  useBackHandler(Boolean(analysis || openRecord), () => {
    if (analysis) setAnalysis(null)
    else if (leaveUnsaved()) { setOpenRecord(null); refresh() }
  }, { web: true })

  const analysisView = analysis && (
    <ResultsAnalysisView
      record={analysis.record}
      register={register}
      marks={analysis.marks}
      onBack={() => setAnalysis(null)}
    />
  )

  if (openRecord) {
    // The grid stays mounted (hidden) while its analysis is open, so typed but
    // unsaved marks are still there when the teacher comes back.
    return (
      <>
        {analysisView}
        <div hidden={Boolean(analysis)}>
          <MarkEntryGrid
            classId={classId}
            record={openRecord}
            backLabel={BACK_LABEL[openRecord.type]}
            onClose={() => { setOpenRecord(null); refresh() }}
            onSaved={() => refresh()}
            onOpenAnalysis={ANALYSIS_TYPES.includes(openRecord.type)
              ? (liveMarks) => setAnalysis({ record: openRecord, marks: liveMarks })
              : null}
          />
        </div>
      </>
    )
  }

  if (analysisView) return analysisView

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="theme-text-muted text-sm">{intro}</p>
        <div className="flex flex-wrap items-center gap-3">
          {periodScoped && records.length > 0 && (
            <TermPeriodFilter records={records} value={viewPeriod} onChange={setViewPeriod} currentPeriod={currentPeriod} />
          )}
          {!creating && <Button size="sm" onClick={() => setCreating(true)}>{newLabel}</Button>}
        </div>
      </div>

      {renderSummary && !loading && !loadError && renderSummary(records)}

      {creating && renderCreate({
        register,
        roster,
        records,
        onCreated: (id) => { setCreating(false); openGrid(id) },
        onCancel: () => setCreating(false),
      })}

      {loading ? (
        <Skeleton className="h-24 rounded-radius-md" />
      ) : loadError ? (
        <div role="alert" className="theme-card border border-red-300 rounded-radius-md p-6 text-center">
          <p className="theme-text font-black">Couldn&apos;t load records</p>
          <p className="theme-text-muted text-sm mt-1">Something went wrong reading this data.</p>
          <button type="button" onClick={refresh} className="mt-2 theme-accent-text text-sm font-black">
            Retry
          </button>
        </div>
      ) : records.length === 0 && !creating ? (
        <div className="theme-card border theme-border rounded-radius-md p-8 text-center">
          <div className="text-4xl mb-2">{emptyIcon}</div>
          <p className="theme-text font-black">{emptyTitle}</p>
          <p className="theme-text-muted text-sm mt-1">{emptyText}</p>
        </div>
      ) : visibleRecords.length === 0 && !creating ? (
        <div className="theme-card border theme-border rounded-radius-md p-6 text-center theme-text-muted text-sm">
          Nothing for the selected term. Switch the view to “All terms” to see other periods.
        </div>
      ) : (
        <ul className="theme-card border theme-border rounded-radius-md divide-y divide-[var(--border)]">
          {visibleRecords.map((rec) => (
            // On a phone the title has the row to itself and the actions sit under it.
            <li key={rec.id} className="flex flex-col sm:flex-row sm:items-center gap-x-3 gap-y-1 p-4">
              <button type="button" onClick={() => openGrid(rec.id)} className="flex-1 min-w-0 text-left">
                <p className="theme-text font-black text-sm break-words">{rec.title}</p>
                <p className="theme-text-muted text-xs mt-1">{(describeRecord || defaultDescribe)(rec)}</p>
              </button>
              <div className="flex items-center gap-4">
                <button type="button" onClick={() => openGrid(rec.id)} className="theme-accent-text text-sm font-black whitespace-nowrap min-h-[44px]">Enter marks</button>
                {ANALYSIS_TYPES.includes(rec.type) && rec.stats?.count > 0 && (
                  <button type="button" onClick={() => openAnalysis(rec.id)} className="theme-accent-text text-sm font-black whitespace-nowrap min-h-[44px]">Analysis</button>
                )}
                <span className="ml-auto sm:ml-0">
                  <ActionMenu
                    icon={MoreVertical}
                    ariaLabel={`More for ${rec.title}`}
                    buttonClassName="w-11 h-11 grid place-items-center rounded-radius-sm theme-text-muted"
                    items={[{ label: 'Delete', danger: true, onSelect: () => setDeleteTarget(rec) }]}
                  />
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this record?"
        message={deleteTarget ? `"${deleteTarget.title}" and its marks will be permanently deleted.` : ''}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
