/**
 * SBA Year Planner — /teacher/generate/sba-planner
 *
 * The third SBA surface (alongside the Studio that creates tasks and the Mark
 * Tracker that records marks): a coverage matrix. For the chosen subject +
 * grade it lays out the official ECZ task set, grouped by term/skill, and lets
 * the teacher advance each task through Planned → Administered → Marked. Shows
 * per-group and overall progress against the mandated counts so nothing is
 * under- or over-assessed. Pure client-side; autosaves per teacher + sheet.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { SBA_CURRICULUM_CBC } from '../../../config/sbaCurriculum'
import { withSbaCurriculum } from '../../../hooks/useSbaCurriculum'
import {
  SBA_TASK_STATUSES,
  buildSbaPlan,
  nextSbaStatus,
  normalizeSbaStatus,
} from '../../../utils/sbaPlanner'
import { downloadSbaPlannerDocx } from '../../../engines/export-engine/sbaPlannerToDocx'
import { buildDownloadName } from '../../../utils/downloadFilename'
import { isFreePlanTeacher, saveSbaPlanGeneration } from '../../../utils/teacherLibraryService'
import { useLibraryAutoSave } from '../../../hooks/useLibraryAutoSave'
import { ListChecks } from 'lucide-react'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import SbaWorkflowNote from '../components/SbaWorkflowNote'
import SbaCurriculumSwitch from '../components/SbaCurriculumSwitch'
import SbaSheetBar from '../components/SbaSheetBar'
import UndoBar from '../components/UndoBar'
import { useSbaSheet } from '../lib/useSbaSheet'
import { useLibraryCatchUp } from '../lib/useLibraryCatchUp'
import { classNameFor } from '../lib/useSbaClass'
import { useToast } from '../../../shared/components/Toast'
import { useDraftManager } from '../../../hooks/draft/useDraftManager'
import { sbaPlannerDescriptor } from '../../../hooks/draft/descriptors/handBuilt'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import DraftStatusIndicator from '../../../shared/components/DraftStatusIndicator'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

const TONE_CLASSES = {
  slate: 'bg-slate-100 text-slate-600 border-slate-300',
  amber: 'bg-amber-100 text-amber-800 border-amber-300',
  sky:   'bg-sky-100 text-sky-800 border-sky-300',
  green: 'bg-emerald-100 text-emerald-800 border-emerald-300',
}
const STATUS_BY_VALUE = Object.fromEntries(SBA_TASK_STATUSES.map((s) => [s.value, s]))

export default function SbaYearPlanner() {
  const { userProfile, isAdmin } = useAuth()
  const toast = useToast()

  // Which plan is open (one per curriculum, subject, grade, class and year).
  const sheet = useSbaSheet({ studioId: 'sba_planner', tool: 'sba_plan', descriptor: sbaPlannerDescriptor })
  const { uid, curriculum, config, autoOld, subject, grade, key } = sheet
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  const [header, setHeader] = useState(() => ({
    school: userProfile?.school || userProfile?.schoolName || '',
    className: '',
    year: String(new Date().getFullYear()),
  }))
  const [statuses, setStatuses] = useState({})
  const [undo, setUndo] = useState(null) // { statuses, message }

  // Library persistence — one saved doc per plan.
  const [generationId, setGenerationId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [dirtySinceSave, setDirtySinceSave] = useState(false)
  const setLibraryBehind = useCallback(() => setDirtySinceSave(true), [])

  const subjectMeta = config.getSubject(subject)
  const plan = useMemo(
    () => buildSbaPlan(subject, grade, statuses, curriculum),
    [subject, grade, statuses, curriculum],
  )

  // One cross-device draft per plan. The library copy (aiGenerations) is saved
  // separately by useLibraryAutoSave.
  const { featureFlags } = usePlatformSettings().settings
  const draft = useDraftManager({
    studioId: 'sba_planner',
    uid,
    draftId: sheet.draftId,
    descriptor: sbaPlannerDescriptor,
    state: { header, statuses, generationId },
    enabled: Boolean(uid && featureFlags?.universalDrafts !== false),
    onRestore: (p) => { fillPlan(p); noteRestored(p) },
  })
  const locked = draft.loading || sheet.opening

  // Direct setters (no markDirty), so an opened plan reads "✓ Saved".
  function fillPlan(p) {
    if (p.header) {
      const { school, className, year } = p.header
      setHeader((h) => ({ school: school || h.school, className: className ?? h.className, year: year || h.year }))
    }
    setStatuses(p.statuses && typeof p.statuses === 'object' ? p.statuses : {})
    setGenerationId(p.generationId ?? null)
  }

  // The recovered plan is taken without asking: opening a plan loads it.
  const acceptRecoveryRef = useRef(draft.acceptRecovery)
  acceptRecoveryRef.current = draft.acceptRecovery
  const recoveryAvailable = draft.recovery.available
  useEffect(() => {
    if (recoveryAvailable) acceptRecoveryRef.current()
  }, [recoveryAvailable])

  // Moving to another plan starts it empty, or from what we were handed; a saved
  // draft then replaces that. Skips the first mount.
  const comboKeyRef = useRef(key)
  const lastGradeRef = useRef(grade)
  const { takeSeed, classes, touchedRef } = sheet
  useEffect(() => {
    if (comboKeyRef.current === key) return
    comboKeyRef.current = key
    const sameGrade = lastGradeRef.current === grade
    lastGradeRef.current = grade
    const seed = takeSeed(key)
    setStatuses(seed?.statuses || {})
    setGenerationId(seed?.generationId ?? null)
    setHeader((h) => ({
      school: seed?.header?.school || h.school,
      className: seed ? seed.header?.className || '' : (sameGrade && h.className) || classNameFor(classes, { grade, subject }),
      year: seed?.header?.year || h.year,
    }))
    setDirtySinceSave(false)
    setUndo(null)
  }, [key, grade, subject, takeSeed, classes])

  const hasWork = Object.keys(statuses).length > 0

  // A plan kept only in the library (its draft has expired): show that copy.
  const filledRef = useRef(null)
  const settled = !locked && !recoveryAvailable
  useEffect(() => {
    if (!settled || !sheet.document || generationId || hasWork || filledRef.current === key) return
    filledRef.current = key
    fillPlan({ ...sheet.document.output, generationId: sheet.document.id })
  }, [settled, sheet.document, generationId, hasWork, key])

  // A draft stored before the library copy's id reached it: saving it must
  // update that copy, not file a second one.
  useEffect(() => {
    if (settled && sheet.document && !generationId && hasWork) setGenerationId(sheet.document.id)
  }, [settled, sheet.document, generationId, hasWork])

  // An untouched first plan takes the class named in the Teaching Profile.
  useEffect(() => {
    if (!settled || touchedRef.current || hasWork || generationId) return
    const className = classNameFor(classes, { grade, subject })
    if (className) setHeader((h) => (h.className ? h : { ...h, className }))
  }, [settled, touchedRef, classes, grade, subject, hasWork, generationId])

  // Mark the saved library copy stale on a genuine *user* edit. (Driven from
  // the mutators below rather than a [header, statuses] effect: that effect
  // also fired on mount and on every draft-restore / profile back-fill, so a
  // freshly-loaded plan always read "Update in library" instead of "Saved".)
  const markDirty = () => { sheet.touch(); setDirtySinceSave(true) }

  // Back-fill the school once the profile resolves (it's often null on first
  // render). Fills only an empty field and writes setHeader directly, so it
  // never marks the plan dirty.
  useEffect(() => {
    if (!userProfile) return
    setHeader((h) => {
      const school = h.school || userProfile.school || userProfile.schoolName || ''
      return school === h.school ? h : { ...h, school }
    })
  }, [userProfile])

  // The saved artifact: header (with raw subject/grade + labels) + statuses.
  // The library detail view rebuilds the plan from these.
  const artifact = useMemo(() => ({
    schemaVersion: 'sba-plan-1.0',
    header: {
      ...header,
      curriculum,
      subject,
      grade,
      subjectLabel: subjectMeta?.label || subject,
      gradeLabel: config.grades.find((g) => g.value === grade)?.label || grade,
    },
    statuses,
  }), [header, curriculum, config, subject, grade, subjectMeta, statuses])

  const changeHeader = (patch) => { markDirty(); setHeader((h) => ({ ...h, ...patch })) }

  function advance(colKey) {
    markDirty()
    setUndo(null)
    setStatuses((s) => ({ ...s, [colKey]: nextSbaStatus(s[colKey]) }))
  }
  function setStatus(colKey, value) {
    markDirty()
    setUndo(null)
    setStatuses((s) => ({ ...s, [colKey]: value }))
  }
  function markAll(value, message) {
    if (!plan) return
    markDirty()
    setUndo({ statuses, message })
    const next = {}
    for (const g of plan.groups) for (const c of g.columns) next[c.key] = value
    setStatuses(next)
  }
  function undoMarkAll() {
    markDirty()
    setStatuses(undo.statuses)
    setUndo(null)
  }

  // Switching re-keys the draft manager, which would drop an edit still inside
  // its debounce window; write the outgoing snapshot (and any unsaved library
  // edit) before the plan is swapped out.
  function beforeSwitch() {
    Promise.resolve(draft.flush?.()).catch(() => {})
    if (hasWork) sheet.keepInList({ className: header.className, year: header.year, generationId })
    if (dirtySinceSave && generationId) onSaveToLibrary({ silent: true, leaving: true })
  }
  function changeTo(change) {
    beforeSwitch()
    sheet.changeTo(change)
  }
  function openSheet(next) {
    beforeSwitch()
    sheet.openSheet(next)
  }
  function newSheet(nextHeader) {
    beforeSwitch()
    sheet.newSheet({ header: { school: header.school, ...nextHeader } })
  }

  const artifactRef = useRef(artifact)
  artifactRef.current = artifact
  async function onSaveToLibrary({ silent = false, leaving = false } = {}) {
    // Leaving the sheet is its last chance to be saved, so it does not wait for
    // a save already on its way (which, offline, may not finish for a long time).
    if (!plan || (saving && !leaving)) return
    const startedFor = key
    setSaving(true)
    try {
      const id = await saveSbaPlanGeneration({ uid, existingId: generationId, artifact: { ...artifact, savedAt: Date.now() } })
      // Saved, but if the teacher has moved to another plan meanwhile
      // this id belongs to the OLD plan — don't adopt it (see SbaMarkTracker).
      if (comboKeyRef.current !== startedFor) return
      setGenerationId(id)
      // Changed again while this save was on its way: that change is still to send.
      if (artifactRef.current === artifact) setDirtySinceSave(false)
      if (!silent) toast.success(generationId ? 'Library copy updated.' : 'Saved to your library.')
    } catch (err) {
      console.error('[SbaYearPlanner] save failed', err)
      if (!silent) toast.error(err?.message || 'Could not save to your library. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // Auto-save to the library so a hand-built SBA plan is never lost.
  useLibraryAutoSave({
    enabled: Object.keys(statuses).length > 0,
    dirty: dirtySinceSave,
    saving,
    onSave: () => onSaveToLibrary({ silent: true }),
  })

  const noteRestored = useLibraryCatchUp({
    sheetKey: key,
    settled,
    savedDocument: sheet.document,
    generationId,
    artifact,
    dirty: dirtySinceSave,
    onBehind: setLibraryBehind,
    save: () => onSaveToLibrary({ silent: true, leaving: true }),
  })

  async function onExport() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'sba_planner' })) return
    if (!plan) return
    const name = buildDownloadName({ docType: 'SBA Year Plan', grade, subject, topic: header.className || header.year })
    try {
      await downloadSbaPlannerDocx(
        { ...plan, statuses },
        {
          ...header,
          curriculum,
          subjectLabel: subjectMeta?.label || subject,
          gradeLabel: config.grades.find((g) => g.value === grade)?.label || grade,
        },
        name,
        { attribution: isFreePlanTeacher({ userProfile, isAdmin }) },
      )
      toast.success('SBA year plan downloaded.')
    } catch (err) {
      console.error('[SbaYearPlanner] docx export failed', err)
      toast.error('Could not build the Word file. Please try again.')
    }
  }

  const summary = plan?.summary

  return (
    <div className="studio-page">
      <SeoHelmet title="SBA Year Planner" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow="SBA Year Planner"
          title="Every ECZ task, tracked to done"
          subtitle="See the exact tasks SBA requires this year, and move each through Planned → Administered → Marked. Nothing missed, nothing over-assessed."
          icon={ListChecks}
        />

        <SbaCurriculumSwitch curriculum={curriculum} onChange={(next) => { if (next !== curriculum) changeTo({ curriculum: next }) }} autoOld={autoOld} disabled={saving} />

        <SbaWorkflowNote current="planner" curriculum={curriculum} />

        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          <Link to={withSbaCurriculum('/teacher/generate/sba', curriculum)} className="studio-btn-ghost">🏫 Create SBA tasks →</Link>
          <Link to={withSbaCurriculum('/teacher/generate/sba-tracker', curriculum)} className="studio-btn-ghost">🧮 Open the Mark Tracker →</Link>
        </div>

        <div className="space-y-6">
          {sheet.openFailed && (
            <p role="alert" className="studio-card p-4 text-sm font-bold">
              We could not open that saved plan. It may have been deleted, or your connection dropped.{' '}
              <Link to="/teacher/library" className="underline">Go to My Library</Link>
            </p>
          )}

          {/* ── Selectors ── */}
          <SbaSheetBar
            sheet={sheet} header={header} onHeader={changeHeader} hasWork={hasWork} disabled={locked}
            onChangeTo={changeTo} onOpenSheet={openSheet} onNewSheet={newSheet}
          />

          {/* ── Overall progress ── */}
          {/* Locked, like the tasks below, until the saved plan has been looked
              for: it replaces these statuses, so none may be set before then. */}
          {plan && (
            <fieldset disabled={locked} aria-busy={locked} className="studio-card p-5 min-w-0">
              {locked && (
                <p role="status" className="text-xs mb-3 font-bold" style={{ color: 'var(--zt-text-muted)' }}>
                  Opening your saved plan…
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <h2 className="studio-display" style={{ fontSize: 20, margin: 0 }}>
                    {subjectMeta?.label} · {config.grades.find((g) => g.value === grade)?.label}
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--zt-text-muted)' }}>
                    {plan.total} marks max{isCbc ? '' : ' → 10%'} · {summary.total} required tasks
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap items-center">
                  <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} online={draft.online} />
                  <button type="button" onClick={() => markAll('not_started', 'Every task set back to the start.')} disabled={!hasWork} className="studio-btn-ghost text-xs disabled:opacity-50">Reset all</button>
                  <button type="button" onClick={() => markAll('marked', 'Every task marked as done.')} className="studio-btn-ghost text-xs">Mark all done</button>
                  <button
                    type="button"
                    onClick={onSaveToLibrary}
                    disabled={saving || (generationId && !dirtySinceSave)}
                    className="studio-btn-ghost text-xs disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : generationId ? (dirtySinceSave ? '💾 Update in library' : '✓ Saved') : '💾 Save to library'}
                  </button>
                  <button type="button" onClick={onExport} className="studio-btn-primary text-xs">📄 Download Word</button>
                </div>
              </div>
              {generationId && (
                <p className="text-xs mb-3" style={{ color: 'var(--zt-text-muted)' }}>
                  In your library — <Link to={`/teacher/library/${generationId}`} className="font-bold underline">open the saved copy</Link>.
                </p>
              )}

              <div className="flex items-center gap-3">
                <div className="flex-1 h-3 rounded-full bg-slate-200 overflow-hidden">
                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${summary.percentComplete}%` }} />
                </div>
                <span className="text-sm font-black text-emerald-700 whitespace-nowrap">
                  {summary.done}/{summary.total} · {summary.percentComplete}%
                </span>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap gap-2 mt-3">
                {SBA_TASK_STATUSES.map((s) => (
                  <span key={s.value} className={`text-xs font-bold px-2 py-0.5 rounded-full border ${TONE_CLASSES[s.tone]}`}>
                    {s.label}
                  </span>
                ))}
                <span className="text-xs theme-text-secondary self-center">— tap a task to advance its status</span>
              </div>
            </fieldset>
          )}

          {/* ── Groups ── */}
          {plan && plan.groups.map((g) => (
            <fieldset key={g.group} disabled={locked} className="studio-card p-5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-black theme-text">{g.group}</h3>
                <span className="text-xs font-bold" style={{ color: 'var(--zt-text-muted)' }}>
                  {g.summary.done}/{g.summary.total} marked · {g.maxMarks} marks
                </span>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {g.columns.map((c) => {
                  const st = normalizeSbaStatus(statuses[c.key])
                  const meta = STATUS_BY_VALUE[st]
                  return (
                    <div key={c.key} className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${TONE_CLASSES[meta.tone]}`}>
                      <button type="button" onClick={() => advance(c.key)} className="flex-1 text-left">
                        <span className="text-sm font-bold block leading-tight">{c.label}</span>
                        <span className="text-xs opacity-80">/{c.max} · {meta.label}</span>
                      </button>
                      <select
                        value={st}
                        onChange={(e) => setStatus(c.key, e.target.value)}
                        aria-label={`${c.label} status`}
                        className="text-xs font-bold rounded-lg border border-white/60 bg-white/70 px-1.5 py-1"
                      >
                        {SBA_TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                  )
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </div>
      {undo && <UndoBar message={undo.message} onUndo={undoMarkAll} onClose={() => setUndo(null)} />}
    </div>
  )
}
