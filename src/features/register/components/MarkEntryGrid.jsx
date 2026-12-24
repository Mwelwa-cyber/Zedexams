/**
 * MarkEntryGrid — enter marks for one Class Register record.
 *
 * The roster is pre-loaded from the record's snapshot, so the teacher only
 * types marks — never names. Totals, percentage, CBC grade, position and the
 * class stats (average, highest, lowest, pass rate) recompute live as marks
 * are entered (src/utils/classRecordMath.js), then persist on Save.
 *
 * A box keeps what was typed. A mark that cannot be right (55 out of 50) is
 * never changed: it turns red, says why, counts as no mark and is left out of
 * the save, which keeps the mark already saved for that box.
 *
 * What is typed and not saved is kept on the device (lib/markDraft.js) and
 * offered back. A save made with no internet is held by the device too: the
 * draft stays until the server has the marks.
 *
 * Wide by nature — uses overflow-x-auto so it scrolls horizontally on phones.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useAutosavePreference } from '../../../hooks/useAutosavePreference'
import { useDebouncedDraftWrite } from '../../../hooks/useDebouncedDraftWrite'
import { useNetworkStatus } from '../../../hooks/useNetworkStatus'
import { sendOrQueue } from '../../../shared/utils/sendOrQueue'
import {
  applyTyped, countCells, markDraftKey, mergeCells, readMarkDraft, settleMarkDraft, withoutCell, writeMarkDraft,
} from '../lib/markDraft'
import { computeRecord, maxTotalOf } from '../../../utils/classRecordMath'
import { saveRecordMarks } from '../../../utils/classRecords'
import { sbaYearFigure, sbaYearLabel, sbaFinalOutOf30, recordCurriculum } from '../lib/sbaRecordConversion'
import { useToast } from '../../../shared/components/Toast'
import Button from '../../../shared/components/Button'
import { useMarkUnsaved } from './registerUnsavedGuard'
import OneLearnerEntry from './OneLearnerEntry'

const GRADE_TONE = {
  Excellent: 'text-emerald-600',
  'Very Good': 'text-emerald-600',
  Good: 'text-blue-600',
  Developing: 'text-amber-600',
  'Needs Improvement': 'text-red-500',
}

// Phones open on one learner at a time; wider screens on the table.
function startsNarrow() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(max-width: 639px)').matches
}

// Sex comes from the class list; shown so the teacher sees boys and girls
// while marking (the results analysis splits on it).
const SEX_LABEL = { M: 'M', F: 'F' }

function Stat({ label, value, suffix = '' }) {
  return (
    <div className="theme-card border theme-border rounded-radius-md px-3 py-2 text-center">
      <p className="theme-text font-display font-black text-lg leading-none">{value}{suffix}</p>
      <p className="theme-text-muted text-[10px] uppercase tracking-wider mt-1">{label}</p>
    </div>
  )
}

const cellId = (rosterId, colKey) => `mark-${rosterId}-${colKey}`

const draftTime = (ms) => new Date(ms).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
})

const countMarks = (n) => `${n} mark${n === 1 ? '' : 's'}`

export default function MarkEntryGrid({
  classId, record, onClose, onSaved, onOpenAnalysis = null, backLabel = 'Back to mark schedules',
}) {
  const toast = useToast()
  const { currentUser } = useAuth() || {}
  const autosave = useAutosavePreference()
  const online = useNetworkStatus()
  const columns = useMemo(() => record.columns || [], [record.columns])
  const snapshot = useMemo(() => record.rosterSnapshot || [], [record.rosterSnapshot])
  // The marks the server has, and those a save has handed to the device but
  // the server has not confirmed yet (no internet).
  const [saved, setSaved] = useState(() => record.marks || {})
  const [queued, setQueued] = useState(null)
  // The text in every box touched since the record was opened.
  const [typed, setTyped] = useState({})
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState(() => (startsNarrow() ? 'one' : 'table'))
  const [learnerIndex, setLearnerIndex] = useState(0)

  const draftKey = markDraftKey(currentUser?.uid, classId, record.id)
  const [offer, setOffer] = useState(() => (autosave ? readMarkDraft(draftKey, record) : null))

  const { live: marks, toSave, wrong } = useMemo(
    () => applyTyped(typed, queued || saved, columns), [typed, queued, saved, columns],
  )
  const unsaved = useMemo(() => applyTyped(typed, saved, columns).unsaved, [typed, saved, columns])
  const changes = useMemo(
    () => countCells(applyTyped(typed, queued || saved, columns).unsaved) - wrong.length,
    [typed, queued, saved, columns, wrong],
  )
  const dirty = changes > 0 || wrong.length > 0
  const errorByCell = useMemo(
    () => new Map(wrong.map((w) => [cellId(w.rosterId, w.colKey), w.error])), [wrong],
  )
  const textFor = (rosterId, colKey) => typed[rosterId]?.[colKey]
    ?? String((queued || saved)[rosterId]?.[colKey] ?? '')
  const errorFor = (rosterId, colKey) => errorByCell.get(cellId(rosterId, colKey)) || ''

  // Kept on the device as they are typed. While an earlier draft is waiting for
  // an answer it stays in there too, under anything typed since.
  const draft = useMemo(() => mergeCells(offer?.cells, unsaved), [offer, unsaved])
  useDebouncedDraftWrite({
    enabled: autosave,
    delay: 400,
    payload: draft,
    write: (cells) => writeMarkDraft(draftKey, cells),
  })

  const { rows, stats } = useMemo(
    () => computeRecord({ snapshot, columns, marks }),
    [snapshot, columns, marks],
  )
  const rowByRoster = useMemo(() => new Map(rows.map((r) => [r.rosterId, r])), [rows])

  // ECZ School-Based Assessment: a learner's marks across the grade's tasks
  // convert to a mark out of 10 (10% of the grade) — obtained ÷ total × 10.
  // Shown only for SBA records; the column maximums sum to the grade total.
  const isSba = record.type === 'sba'
  const isSbaFinal = record.type === 'sba_final'
  const sbaMax = useMemo(() => maxTotalOf(columns), [columns])
  const isCbcSba = recordCurriculum(record) === 'cbc'
  const sbaLabel = sbaYearLabel(record)
  const sba10 = (total) => sbaYearFigure(record, total, sbaMax)
  const sbaClassAvg = useMemo(() => {
    const marked = rows.filter((r) => r.sat)
    if (!isSba || marked.length === 0) return 0
    return Math.round(marked.reduce((sum, r) => sum + sba10(r.total), 0) / marked.length)
  }, [isSba, rows, sbaMax]) // eslint-disable-line react-hooks/exhaustive-deps

  // Marks reach the class record only on Save, so ask before a tab close or a
  // reload leaves some behind.
  useEffect(() => {
    if (!dirty) return undefined
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // Publish the dirty flag to the Class Register shell so its tab links, the
  // "← Class List" / "Edit" links and Archive confirm before an SPA navigation
  // unmounts this grid and discards the marks. No-op when opened outside the
  // shell (the grid's own Back button + beforeunload still cover those paths).
  useMarkUnsaved(dirty)

  const setMark = useCallback((rosterId, colKey, text) => {
    setTyped((prev) => ({ ...prev, [rosterId]: { ...(prev[rosterId] || {}), [colKey]: text } }))
    // What is typed now replaces the older mark waiting to be put back here.
    setOffer((prev) => withoutCell(prev, rosterId, colKey))
  }, [])

  function putDraftBack() {
    setTyped((prev) => mergeCells(offer.cells, prev))
    setOffer(null)
  }

  function goToWrong({ rosterId, colKey }) {
    setLearnerIndex(Math.max(0, snapshot.findIndex((s) => s.rosterId === rosterId)))
    setTimeout(() => document.getElementById(cellId(rosterId, colKey))?.focus(), 0)
  }

  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function handleSave() {
    const sending = toSave
    const left = wrong.length
    const skipped = left ? ` ${countMarks(left)} still to correct ${left === 1 ? 'was' : 'were'} not saved.` : ''
    setSaving(true)
    const write = saveRecordMarks(classId, record.id, { marks: sending, snapshot, columns })
    // Runs whenever the server answers, even after this screen is closed.
    write.then((savedStats) => {
      settleMarkDraft(draftKey, record, sending)
      if (!mounted.current) return
      setSaved(sending)
      setQueued((q) => (q === sending ? null : q))
      onSaved?.(savedStats)
    }).catch(() => { /* a refusal is reported below */ })
    try {
      const result = await sendOrQueue(write, {
        onLateError: (err) => {
          console.warn('[MarkEntryGrid] a queued save was refused', err)
          toast.error(`Your marks for ${record.title} did not upload. Open it and press Save marks again.`)
          if (mounted.current) setQueued((q) => (q === sending ? null : q))
        },
      })
      if (result === 'sent') toast.success(`Marks saved.${skipped}`)
      else if (mounted.current) setQueued(sending)
    } catch (err) {
      toast.error(`Could not save marks: ${err.message || 'unexpected error'}`)
    } finally {
      if (mounted.current) setSaving(false)
    }
  }

  // One line that is always true about where the marks are.
  const status = queued && !dirty
    ? (online ? 'Saved on this device. Still uploading.' : 'Saved on this device. They will upload when you are online.')
    : changes > 0
      ? `${countMarks(changes)} not saved yet.${autosave ? ' Kept on this device while you type.' : ''}`
      : ''
  const saveButton = (extra = '') => (
    <Button onClick={handleSave} loading={saving} disabled={changes === 0} className={extra}>
      {dirty ? 'Save marks' : 'Saved'}
    </Button>
  )
  const dash = (value) => (value == null ? '–' : value)
  // With nobody marked there is no average to show, and 0% would read as one.
  const statOf = (value) => (stats.count ? value : '–')

  const cellInput = 'w-16 rounded border theme-card theme-text px-1.5 py-1 text-sm text-center'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <button
            type="button"
            onClick={() => {
              if (!dirty || window.confirm('You have unsaved marks. Leave without saving?')) onClose()
            }}
            className="theme-text-muted text-xs font-black uppercase tracking-wider hover:theme-accent-text"
          >
            ← {backLabel}
          </button>
          <h3 className="theme-text font-display font-black text-xl mt-1">{record.title}</h3>
        </div>
        <div className="flex gap-2">
          {onOpenAnalysis && (
            <Button variant="secondary" onClick={() => onOpenAnalysis(marks)}>Results analysis</Button>
          )}
          {saveButton()}
        </div>
      </div>

      {offer && (
        <div role="status" className="rounded-radius-md border border-amber-300 bg-amber-50 text-amber-900 px-4 py-3 text-sm">
          <p className="font-bold">
            You typed {countMarks(offer.count)} here that {offer.count === 1 ? 'was' : 'were'} not saved ({draftTime(offer.savedAt)}).
          </p>
          <div className="flex flex-wrap gap-x-4 mt-1">
            <button type="button" onClick={putDraftBack} className="min-h-[44px] font-black underline">Put {offer.count === 1 ? 'it' : 'them'} back</button>
            <button type="button" onClick={() => setOffer(null)} className="min-h-[44px] font-bold underline">Throw {offer.count === 1 ? 'it' : 'them'} away</button>
          </div>
        </div>
      )}

      {wrong.length > 0 && (
        <div role="status" className="rounded-radius-md border border-red-300 bg-red-50 text-red-900 px-4 py-3 text-sm">
          <p className="font-bold">
            {countMarks(wrong.length)} to correct. {wrong.length === 1 ? 'It is' : 'They are'} not counted or saved until then.
          </p>
          <ul>
            {wrong.slice(0, 5).map((w) => (
              <li key={cellId(w.rosterId, w.colKey)}>
                <button type="button" onClick={() => goToWrong(w)} className="min-h-[36px] underline text-left">
                  {snapshot.find((s) => s.rosterId === w.rosterId)?.fullName}, {columns.find((c) => c.key === w.colKey)?.label}: {w.text}. {w.error}.
                </button>
              </li>
            ))}
          </ul>
          {wrong.length > 5 && <p>And {wrong.length - 5} more, shown in red.</p>}
        </div>
      )}

      {/* Live class stats */}
      <div className={`grid grid-cols-3 gap-2 ${isSba ? 'sm:grid-cols-6' : 'sm:grid-cols-5'}`}>
        <Stat label="Have marks" value={`${stats.count} of ${stats.enrolled}`} />
        <Stat label="Class avg" value={statOf(stats.classAverage)} suffix={stats.count ? '%' : ''} />
        <Stat label="Highest" value={statOf(stats.highest)} />
        <Stat label="Lowest" value={statOf(stats.lowest)} />
        <Stat label="Pass rate" value={statOf(stats.passRate)} suffix={stats.count ? '%' : ''} />
        {isSba && <Stat label={isCbcSba ? 'Avg %' : 'SBA avg'} value={statOf(sbaClassAvg)} suffix={!stats.count ? '' : isCbcSba ? '%' : '/10'} />}
      </div>
      {isSba && (
        <p className="theme-text-muted text-xs -mt-1">
          {isCbcSba ?
            'New-curriculum SBA — submit each learner\u2019s raw total to ECZ; the Percent column is for your own use. The 30% weighting is applied to the Grade 4 + 5 total.' :
            'ECZ School-Based Assessment — each learner\u2019s total converts to a mark out of 10 (their 10% for this grade), ready for the OMES portal.'}
        </p>
      )}

      {snapshot.length === 0 ? (
        <div className="theme-card border theme-border rounded-radius-md p-6 text-center theme-text-muted text-sm">
          This record has no learners. Add learners to the class list, then create a new schedule.
        </div>
      ) : (
        <>
        <div className="grid grid-cols-2 gap-1 rounded-full border theme-border p-1 max-w-xs" role="tablist" aria-label="How to enter marks">
          {[['one', 'One learner'], ['table', 'Whole table']].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={view === value}
              onClick={() => setView(value)}
              className={`text-xs font-black py-2 rounded-full ${view === value ? 'theme-accent-text bg-black/5' : 'theme-text-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {view === 'one' ? (
          <OneLearnerEntry
            snapshot={snapshot}
            columns={columns}
            marks={marks}
            rowByRoster={rowByRoster}
            setMark={setMark}
            textFor={textFor}
            errorFor={errorFor}
            cellId={cellId}
            index={learnerIndex}
            setIndex={setLearnerIndex}
          />
        ) : (
        <div className="overflow-x-auto theme-card border theme-border rounded-radius-md">
          <table className="w-full text-sm">
            <thead>
              <tr className="theme-text-muted text-[11px] uppercase tracking-wider text-left border-b theme-border">
                <th className="px-2 py-2 w-10">#</th>
                <th className="px-2 py-2 min-w-[7.5rem] sticky left-0 z-10 theme-card">Learner</th>
                <th className="px-2 py-2 text-center" title="From the class list">Sex</th>
                {columns.map((c) => (
                  <th key={c.key} className="px-2 py-2 text-center whitespace-nowrap">
                    {c.label}<span className="theme-text-muted font-normal"> /{c.max}</span>
                  </th>
                ))}
                <th className="px-2 py-2 text-center whitespace-nowrap">{isSbaFinal && !isCbcSba ? 'Final /30' : 'Total'}</th>
                <th className="px-2 py-2 text-center">%</th>
                {isSba && <th className="px-2 py-2 text-center whitespace-nowrap">{sbaLabel.column}</th>}
                {isSbaFinal && isCbcSba && <th className="px-2 py-2 text-center whitespace-nowrap">Final /30</th>}
                {!isSbaFinal && <th className="px-2 py-2 text-center">Grade</th>}
                <th className="px-2 py-2 text-center">Pos</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.map((s, i) => {
                const r = rowByRoster.get(s.rosterId) || {}
                return (
                  <tr key={s.rosterId} className="border-b theme-border last:border-0">
                    <td className="px-2 py-1.5 theme-text-muted">{s.learnerNumber || i + 1}</td>
                    <td className="px-2 py-1.5 theme-text font-bold min-w-[7.5rem] max-w-[9rem] sm:max-w-[14rem] break-words sticky left-0 z-10 theme-card">{s.fullName}</td>
                    <td className="px-2 py-1.5 text-center theme-text-muted text-xs">{SEX_LABEL[s.gender] || ''}</td>
                    {columns.map((c) => {
                      const error = errorFor(s.rosterId, c.key)
                      const id = cellId(s.rosterId, c.key)
                      return (
                        <td key={c.key} className="px-2 py-1.5 text-center align-top">
                          <input
                            id={id}
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={textFor(s.rosterId, c.key)}
                            onChange={(e) => setMark(s.rosterId, c.key, e.target.value)}
                            className={`${cellInput} ${error ? 'border-red-500' : 'theme-border'}`}
                            aria-label={`${c.label} mark for ${s.fullName}`}
                            aria-invalid={Boolean(error)}
                            aria-describedby={error ? `${id}-error` : undefined}
                          />
                          {error && <p id={`${id}-error`} className="text-red-600 text-[11px] font-bold leading-tight mt-0.5 w-16 mx-auto">{error}</p>}
                        </td>
                      )
                    })}
                    <td className="px-2 py-1.5 text-center theme-text font-black">{dash(r.total)}</td>
                    <td className="px-2 py-1.5 text-center theme-text-muted">{r.sat ? `${r.percentage}%` : '–'}</td>
                    {isSba && <td className="px-2 py-1.5 text-center theme-accent-text font-black">{r.sat ? sba10(r.total) : '–'}</td>}
                    {isSbaFinal && isCbcSba && <td className="px-2 py-1.5 text-center theme-accent-text font-black">{r.sat ? sbaFinalOutOf30(record, r.total) : '–'}</td>}
                    {!isSbaFinal && (
                      <td className={`px-2 py-1.5 text-center text-xs font-black ${GRADE_TONE[r.gradeLabel] || 'theme-text-muted'}`}>
                        {r.gradeLabel}
                      </td>
                    )}
                    <td className="px-2 py-1.5 text-center theme-text font-black">{dash(r.position)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        )}
        {view === 'table' && stats.count < stats.enrolled && (
          <p className="theme-text-muted text-xs">
            – means absent or not marked. A learner with no marks is left out of the average, the pass rate and the positions.
          </p>
        )}
        {/* The end of a long list is where a teacher finishes typing. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {saveButton('w-full sm:w-auto min-h-[48px]')}
          {status && <p role="status" className="theme-text-muted text-xs">{status}</p>}
        </div>
        </>
      )}
    </div>
  )
}
