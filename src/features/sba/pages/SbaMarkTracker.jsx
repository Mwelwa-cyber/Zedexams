/**
 * SBA Mark Tracker — /teacher/generate/sba-tracker
 *
 * Pure client-side tool (no AI, no usage meter). The teacher picks a subject +
 * grade; the tracker lays out the official ECZ task columns from the blueprint,
 * the teacher keys each pupil's raw marks, and the tool computes the raw total
 * and the converted 10%-per-grade SBA mark for every pupil — the figure
 * schools retain and enter on the ECZ OMES portal. A small combiner turns the
 * three per-grade marks into the cumulative /30 entered in Grade 7.
 *
 * Each class and year has its own sheet, saved as a draft and in the library.
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { combineFinalSbaMark, SBA_MAX_FINAL_MARK } from '../../../config/sba'
import { combineSbaCbcMarks, getSbaCbcGradeTotal, SBA_CBC_WEIGHT } from '../../../config/sbaCbc'
import { SBA_CURRICULUM_CBC, convertSheetMark } from '../../../config/sbaCurriculum'
import { withSbaCurriculum } from '../../../hooks/useSbaCurriculum'
import { downloadSbaTrackerDocx } from '../../../engines/export-engine/sbaTrackerToDocx'
import { downloadSbaTrackerXlsx } from '../../../engines/export-engine/sbaTrackerToXlsx'
import { buildDownloadName } from '../../../utils/downloadFilename'
import { isFreePlanTeacher, saveSbaMarkSheetGeneration } from '../../../utils/teacherLibraryService'
import { useLibraryAutoSave } from '../../../hooks/useLibraryAutoSave'
import { Calculator } from 'lucide-react'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import SbaWorkflowNote from '../components/SbaWorkflowNote'
import SbaCurriculumSwitch from '../components/SbaCurriculumSwitch'
import SbaSheetBar from '../components/SbaSheetBar'
import UndoBar from '../components/UndoBar'
import { useSbaSheet } from '../lib/useSbaSheet'
import { useLibraryCatchUp } from '../lib/useLibraryCatchUp'
import { classNameFor } from '../lib/useSbaClass'
import { addClassNames, goodMarks, hasMarks, isStandInName, readMark, rowName, storedMark } from '../lib/markEntry'
import { useToast } from '../../../shared/components/Toast'
import { useDraftManager } from '../../../hooks/draft/useDraftManager'
import { sbaTrackerDescriptor } from '../../../hooks/draft/descriptors/handBuilt'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import DraftStatusIndicator from '../../../shared/components/DraftStatusIndicator'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

const ImportFromClassListModal = lazy(() => import('../../../shared/components/ImportFromClassListModal'))

let rowSeq = 0
const newPupil = () => ({ id: `p${Date.now()}-${rowSeq += 1}`, name: '', marks: {} })
const blankPupils = (n) => Array.from({ length: n }, () => newPupil())
// A saved sheet's pupils carry no row ids; an empty sheet starts with five rows.
const rowsFrom = (pupils) => (Array.isArray(pupils) && pupils.length
  ? pupils.map((p) => ({ ...newPupil(), ...p, marks: { ...p.marks } }))
  : blankPupils(5))
const NO_COMBO = { g4: '', g5: '', g6: '', g7: '' }

export default function SbaMarkTracker() {
  const { userProfile, isAdmin } = useAuth()
  const toast = useToast()

  // Which sheet is open (one per curriculum, subject, grade, class and year).
  const sheet = useSbaSheet({ studioId: 'sba_tracker', tool: 'sba_mark_sheet', descriptor: sbaTrackerDescriptor })
  const { uid, curriculum, config, autoOld, subject, grade, key } = sheet
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  const [header, setHeader] = useState(() => ({
    school: userProfile?.school || userProfile?.schoolName || '',
    className: '',
    year: String(new Date().getFullYear()),
  }))
  const [pupils, setPupils] = useState(() => blankPupils(5))
  const [confirmClear, setConfirmClear] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [removed, setRemoved] = useState(null) // { pupil, index, name }

  // Library persistence — one saved doc per sheet.
  const [generationId, setGenerationId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [dirtySinceSave, setDirtySinceSave] = useState(false)
  const setLibraryBehind = useCallback(() => setDirtySinceSave(true), [])

  // Cumulative combiner (decoupled — the three grades are different years).
  const [combo, setCombo] = useState(NO_COMBO)

  const subjectMeta = config.getSubject(subject)
  const blueprint = useMemo(() => config.getBlueprint(subject, grade), [config, subject, grade])
  const columns = useMemo(() => blueprint?.columns || [], [blueprint])
  const total = blueprint?.total || 0

  // Group columns into header bands (Term 1 / Listening & Speaking / …).
  const groups = useMemo(() => {
    const out = []
    for (const c of columns) {
      const last = out[out.length - 1]
      if (last && last.group === c.group) last.span += 1
      else out.push({ group: c.group, span: 1 })
    }
    return out
  }, [columns])

  // One cross-device draft per sheet. The library copy (aiGenerations) is saved
  // separately by useLibraryAutoSave.
  const { featureFlags } = usePlatformSettings().settings
  const draft = useDraftManager({
    studioId: 'sba_tracker',
    uid,
    draftId: sheet.draftId,
    descriptor: sbaTrackerDescriptor,
    state: { header, pupils, generationId },
    enabled: Boolean(uid && featureFlags?.universalDrafts !== false),
    onRestore: (p) => { fillSheet(p); noteRestored(p) },
  })
  const locked = draft.loading || sheet.opening

  // Direct setters (no markDirty), so an opened sheet reads "✓ Saved".
  function fillSheet(p) {
    if (p.header) {
      const { school, className, year } = p.header
      setHeader((h) => ({ school: school || h.school, className: className ?? h.className, year: year || h.year }))
    }
    setPupils(rowsFrom(p.pupils))
    setGenerationId(p.generationId ?? null)
  }

  // The recovered sheet is taken without asking: opening a sheet loads it.
  // Called through a ref so the effect never re-fires on the changing object.
  const acceptRecoveryRef = useRef(draft.acceptRecovery)
  acceptRecoveryRef.current = draft.acceptRecovery
  const recoveryAvailable = draft.recovery.available
  useEffect(() => {
    if (recoveryAvailable) acceptRecoveryRef.current()
  }, [recoveryAvailable])

  // Moving to another sheet starts it empty, or from what we were handed (a
  // library copy, a new class); a saved draft then replaces that. Skips the
  // first mount.
  const comboKeyRef = useRef(key)
  const lastGradeRef = useRef(grade)
  const { takeSeed, classes } = sheet
  useEffect(() => {
    if (comboKeyRef.current === key) return
    comboKeyRef.current = key
    const sameGrade = lastGradeRef.current === grade
    lastGradeRef.current = grade
    const seed = takeSeed(key)
    setPupils(rowsFrom(seed?.pupils))
    setGenerationId(seed?.generationId ?? null)
    setHeader((h) => ({
      school: seed?.header?.school || h.school,
      className: seed ? seed.header?.className || '' : (sameGrade && h.className) || classNameFor(classes, { grade, subject }),
      year: seed?.header?.year || h.year,
    }))
    setDirtySinceSave(false)
    setRemoved(null)
    setCombo(NO_COMBO)
  }, [key, grade, subject, takeSeed, classes])

  const named = useMemo(
    () => pupils.map((p, i) => ({ ...p, name: rowName(p, i) })).filter((p) => p.name),
    [pupils],
  )
  const hasWork = named.length > 0

  // A sheet kept only in the library (its draft has expired): show that copy.
  const filledRef = useRef(null)
  const settled = !locked && !recoveryAvailable
  useEffect(() => {
    if (!settled || !sheet.document || generationId || hasWork || filledRef.current === key) return
    filledRef.current = key
    fillSheet({ ...sheet.document.output, generationId: sheet.document.id })
  }, [settled, sheet.document, generationId, hasWork, key])

  // A draft stored before the library copy's id reached it: saving it must
  // update that copy, not file a second one.
  useEffect(() => {
    if (settled && sheet.document && !generationId && hasWork) setGenerationId(sheet.document.id)
  }, [settled, sheet.document, generationId, hasWork])

  // An untouched first sheet takes the class named in the Teaching Profile.
  const { touchedRef } = sheet
  useEffect(() => {
    if (!settled || touchedRef.current || hasWork || generationId) return
    const className = classNameFor(classes, { grade, subject })
    if (className) setHeader((h) => (h.className ? h : { ...h, className }))
  }, [settled, touchedRef, classes, grade, subject, hasWork, generationId])

  // Mark the saved library copy stale on a genuine *user* edit. (Driven from
  // the mutators below rather than a [header, pupils] effect: that effect also
  // fired on mount and on every draft-restore / profile back-fill, so a
  // freshly-loaded sheet always read "Update in library" instead of "Saved".)
  const markDirty = () => { sheet.touch(); setDirtySinceSave(true) }

  // Back-fill the school once the profile resolves (it's often null on first
  // render, so the lazy initializer leaves it blank). Fills only an empty field
  // and writes setHeader directly, so it never marks the sheet dirty.
  useEffect(() => {
    if (!userProfile) return
    setHeader((h) => {
      const school = h.school || userProfile.school || userProfile.schoolName || ''
      return school === h.school ? h : { ...h, school }
    })
  }, [userProfile])

  const changeHeader = (patch) => { markDirty(); setHeader((h) => ({ ...h, ...patch })) }

  function updatePupil(id, updater) {
    markDirty()
    setPupils((list) => list.map((p) => (p.id === id ? updater(p) : p)))
  }
  // A mark that can't be right stays as typed and is shown as a problem.
  function setMark(id, colKey, typed, max) {
    const value = storedMark(typed, max)
    updatePupil(id, (p) => {
      const marks = { ...p.marks }
      if (value === undefined) delete marks[colKey]
      else marks[colKey] = value
      return { ...p, marks }
    })
  }
  // Marks in a row with no name would be left out, so the row gets a name.
  function nameRow(id) {
    setPupils((list) => {
      const i = list.findIndex((p) => p.id === id)
      if (i < 0 || list[i].name.trim() || !hasMarks(list[i])) return list
      return list.map((p, n) => (n === i ? { ...p, name: rowName(p, n) } : p))
    })
  }
  const addPupils = (n) => { markDirty(); setPupils((list) => [...list, ...blankPupils(n)]) }
  function removePupil(id) {
    const index = pupils.findIndex((p) => p.id === id)
    const pupil = pupils[index]
    if (!pupil) return
    markDirty()
    setPupils((list) => list.filter((p) => p.id !== id))
    if (rowName(pupil, index)) setRemoved({ pupil, index, name: rowName(pupil, index) })
  }
  function undoRemove() {
    markDirty()
    setPupils((list) => [...list.slice(0, removed.index), removed.pupil, ...list.slice(removed.index)])
    setRemoved(null)
  }

  const wrongMarks = pupils.reduce(
    (n, p) => n + columns.filter((c) => readMark(p.marks?.[c.key], c.max).problem).length, 0,
  )

  function rowTotal(p) {
    return Object.values(goodMarks(p.marks, columns)).reduce((s, v) => s + v, 0)
  }

  const artifact = useMemo(() => ({
    schemaVersion: 'sba-mark-sheet-1.0',
    header: {
      ...header,
      curriculum,
      subject,
      grade,
      subjectLabel: subjectMeta?.label || subject,
      gradeLabel: config.grades.find((g) => g.value === grade)?.label || grade,
    },
    columns,
    total,
    pupils: named.map((p) => ({ name: p.name, marks: goodMarks(p.marks, columns) })),
  }), [header, curriculum, config, subjectMeta, subject, grade, columns, total, named])

  function clearAll() {
    markDirty()
    setPupils(blankPupils(5))
    draft.clear().catch(() => {})
    setConfirmClear(false)
    toast.info('Cleared this sheet.')
  }

  const artifactRef = useRef(artifact)
  artifactRef.current = artifact
  async function onSaveToLibrary({ silent = false, leaving = false } = {}) {
    // Leaving the sheet is its last chance to be saved, so it does not wait for
    // a save already on its way (which, offline, may not finish for a long time).
    if (!named.length || (saving && !leaving)) return
    const startedFor = key
    setSaving(true)
    try {
      const id = await saveSbaMarkSheetGeneration({ uid, existingId: generationId, artifact: { ...artifact, savedAt: Date.now() } })
      // The sheet was saved, but if the teacher has since moved to another
      // sheet this id belongs to the OLD one — don't adopt it here, or the next
      // edit would overwrite the old library item with the new sheet.
      if (comboKeyRef.current !== startedFor) return
      setGenerationId(id)
      // Changed again while this save was on its way: that change is still to send.
      if (artifactRef.current === artifact) setDirtySinceSave(false)
      if (!silent) toast.success(generationId ? 'Library copy updated.' : 'Saved to your library.')
    } catch (err) {
      console.error('[SbaMarkTracker] save failed', err)
      if (!silent) toast.error(err?.message || 'Could not save to your library. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // Switching re-keys the draft manager, which would drop an edit still inside
  // its debounce window. Write the outgoing snapshot first (under its own key),
  // and push a pending library edit before the sheet is swapped out.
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

  // ── Load a class from the Class List ──
  // The names go on that class's own sheet, which may not be the open one.
  const [classToAdd, setClassToAdd] = useState(null) // { register, entries, key }
  function onClassPicked({ register, entries }) {
    setImportOpen(false)
    if (!entries.length) {
      toast.info(`${register.className} has no learners yet. Add them in your Class List first.`)
      return
    }
    const classGrade = `G${register.grade}`
    if (!config.grades.some((g) => g.value === classGrade)) {
      toast.info(`${register.className} is not in a grade that has SBA here. The ${config.short.toLowerCase()} has SBA in ${config.grades.map((g) => g.label).join(', ')}.`)
      return
    }
    const same = (h) => String(h.className || '').trim().toLowerCase() === String(register.className || '').trim().toLowerCase()
      && (!register.year || String(h.year || '') === String(register.year))
    const here = classGrade === grade && (!hasWork || !header.className || same(header))
    if (here) { addClass({ register, entries }); return }
    beforeSwitch()
    const target = sheet.openClassSheet({
      grade: classGrade, className: register.className, year: String(register.year || header.year), school: header.school, same,
    })
    setClassToAdd({ register, entries, key: target })
  }
  function addClass({ register, entries }) {
    markDirty()
    const next = addClassNames(pupils, entries)
    setPupils(next.pupils)
    setHeader((h) => ({
      ...h, school: h.school || register.school || '', className: register.className || h.className, year: String(register.year || h.year),
    }))
    toast.success(next.added
      ? `${next.added} learner${next.added === 1 ? '' : 's'} added from ${register.className}.`
      : `Every learner in ${register.className} is already on this sheet.`)
  }
  const addClassRef = useRef(addClass)
  addClassRef.current = addClass
  useEffect(() => {
    if (!classToAdd || classToAdd.key !== key || !settled) return
    setClassToAdd(null)
    addClassRef.current(classToAdd)
  }, [classToAdd, key, settled])

  // Auto-save to the library so a hand-built SBA mark sheet is never lost.
  useLibraryAutoSave({
    enabled: named.length > 0,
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

  async function onExportDocx() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'sba_tracker' })) return
    if (!named.length) return
    const name = buildDownloadName({ docType: 'SBA Mark Schedule', grade, subject, topic: header.className || header.year })
    try {
      await downloadSbaTrackerDocx(artifact, name, { attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
      toast.success('SBA mark schedule downloaded.')
    } catch (err) {
      console.error('[SbaMarkTracker] docx export failed', err)
      toast.error('Could not build the Word file. Please try again.')
    }
  }

  async function onExportXlsx() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'sba_tracker' })) return
    if (!named.length) return
    const name = buildDownloadName({ docType: 'SBA Mark Schedule', grade, subject, topic: header.className || header.year, ext: 'xlsx' })
    try {
      await downloadSbaTrackerXlsx(artifact, name)
      toast.success('Excel workbook downloaded — the SBA mark stays live when you edit marks.')
    } catch (err) {
      console.error('[SbaMarkTracker] xlsx export failed', err)
      toast.error('Could not build the Excel file. Please try again.')
    }
  }

  const comboMax = (k) => (isCbc ? getSbaCbcGradeTotal(subject, k.toUpperCase()) : 10)
  const comboMark = (k) => readMark(combo[k], comboMax(k))
  const finalMark = combineFinalSbaMark({
    g5: comboMark('g5').value || 0,
    g6: comboMark('g6').value || 0,
    g7: comboMark('g7').value || 0,
  })
  // New curriculum: raw marks from both grades, weighted to the 30% share.
  const cbcFinal = combineSbaCbcMarks(subject, { g4: comboMark('g4').value || 0, g5: comboMark('g5').value || 0 })
  const comboInput = (k, label) => {
    const { problem } = comboMark(k)
    return (
      <div key={k}>
        <label className="studio-label" htmlFor={`sba-combo-${k}`}>{label}</label>
        <input
          id={`sba-combo-${k}`} type="text" inputMode="numeric" value={combo[k]} maxLength={6}
          aria-invalid={Boolean(problem)} aria-describedby={problem ? `sba-combo-${k}-problem` : undefined}
          onChange={(e) => setCombo((c) => ({ ...c, [k]: e.target.value }))}
          className={`studio-input w-28 text-center ${problem ? '!border-rose-600' : ''}`}
        />
        {problem && <p id={`sba-combo-${k}-problem`} className="text-xs font-bold text-rose-700 mt-1">{problem}</p>}
      </div>
    )
  }

  return (
    <div className="studio-page">
      <SeoHelmet title="SBA Mark Tracker" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow="SBA Mark Tracker"
          title={isCbc ? 'Raw marks in — the ECZ record out' : 'Raw marks in — the ECZ 10% out'}
          subtitle={isCbc
            ? "Enter each pupil's task marks against the official ECZ 2026 schedule. Totals are worked out for you, and the combined Grade 4 + 5 SBA share is below."
            : "Enter each pupil's task marks against the official ECZ blueprint. The converted SBA mark is calculated for you, ready for the OMES portal."}
          icon={Calculator}
        />

        <SbaCurriculumSwitch curriculum={curriculum} onChange={(next) => { if (next !== curriculum) changeTo({ curriculum: next }) }} autoOld={autoOld} disabled={saving} />

        <SbaWorkflowNote current="tracker" curriculum={curriculum} />

        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          <Link to={withSbaCurriculum('/teacher/generate/sba', curriculum)} className="studio-btn-ghost">🏫 Create SBA tasks →</Link>
          <Link to={withSbaCurriculum('/teacher/generate/sba-planner', curriculum)} className="studio-btn-ghost">🗂️ Year Planner →</Link>
        </div>

        <div className="space-y-6">
          {sheet.openFailed && (
            <p role="alert" className="studio-card p-4 text-sm font-bold">
              We could not open that saved mark sheet. It may have been deleted, or your connection dropped.{' '}
              <Link to="/teacher/library" className="underline">Go to My Library</Link>
            </p>
          )}

          {/* ── Class + sheet selectors ── */}
          <SbaSheetBar
            sheet={sheet} header={header} onHeader={changeHeader} hasWork={hasWork} disabled={locked}
            onChangeTo={changeTo} onOpenSheet={openSheet} onNewSheet={newSheet}
          >
            <button type="button" onClick={() => setImportOpen(true)} disabled={locked} className="studio-btn-ghost text-xs min-h-[44px]">
              👥 Load a class from Class List
            </button>
            <p className="text-xs w-full" style={{ color: 'var(--zt-text-muted)' }}>
              {subjectMeta?.label} · {config.grades.find((g) => g.value === grade)?.label}: <strong>{columns.length} tasks</strong>,
              maximum <strong>{total} marks</strong>{isCbc ? ' — raw marks are what you submit to ECZ.' : ' → converted to 10%.'}
            </p>
          </SbaSheetBar>

          {/* ── Pupils & marks ── locked until the saved sheet has been looked
              for: it replaces these rows, so nothing may be typed before then. */}
          <fieldset disabled={locked} aria-busy={locked} className="studio-card p-5 min-w-0">
            {locked && (
              <p role="status" className="text-xs mb-3 font-bold" style={{ color: 'var(--zt-text-muted)' }}>
                Opening your saved sheet…
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="studio-display" style={{ fontSize: 20, margin: 0 }}>Pupils and task marks</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--zt-text-muted)' }}>
                  {named.length} pupil{named.length === 1 ? '' : 's'} · empty rows are ignored
                </p>
              </div>
              <div className="flex gap-2 flex-wrap items-center">
                <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} online={draft.online} />
                <button type="button" onClick={() => addPupils(1)} className="studio-btn-ghost text-xs">+ Add pupil</button>
                <button type="button" onClick={() => addPupils(5)} className="studio-btn-ghost text-xs">+ Add 5</button>
                <button type="button" onClick={() => setConfirmClear(true)} className="studio-btn-ghost text-xs text-rose-700">Clear</button>
                <button
                  type="button"
                  onClick={onSaveToLibrary}
                  disabled={!named.length || saving || (generationId && !dirtySinceSave)}
                  className="studio-btn-ghost text-xs disabled:opacity-50"
                >
                  {saving ? 'Saving…' : generationId ? (dirtySinceSave ? '💾 Update in library' : '✓ Saved') : '💾 Save to library'}
                </button>
                <button type="button" onClick={onExportXlsx} disabled={!named.length} className="studio-btn-ghost text-xs disabled:opacity-50">
                  📊 Download Excel
                </button>
                <button type="button" onClick={onExportDocx} disabled={!named.length} className="studio-btn-primary text-xs disabled:opacity-50">
                  📄 Download Word
                </button>
              </div>
            </div>
            {generationId && (
              <p className="text-xs mb-2 -mt-2" style={{ color: 'var(--zt-text-muted)' }}>
                In your library — <Link to={`/teacher/library/${generationId}`} className="font-bold underline">open the saved copy</Link>.
              </p>
            )}

            {wrongMarks > 0 && (
              <p role="status" className="text-sm font-bold text-rose-700 mb-3">
                {wrongMarks === 1 ? '1 mark needs' : `${wrongMarks} marks need`} fixing (in red). Until then {wrongMarks === 1 ? 'it is' : 'they are'} left
                out of the totals, your library copy and the downloads.
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="text-sm border-collapse min-w-[720px]">
                <thead>
                  <tr className="text-xs font-black uppercase tracking-wide" style={{ color: 'var(--zt-text-muted)' }}>
                    <th className="py-1.5 pr-2 w-8 text-left" rowSpan={2}>SN</th>
                    <th className="py-1.5 pr-2 text-left sticky left-0" style={{ background: 'var(--zt-card)' }} rowSpan={2}>Pupil's name</th>
                    {groups.map((g, i) => (
                      <th key={i} colSpan={g.span} className="py-1 px-1 text-center border-b theme-border">{g.group}</th>
                    ))}
                    <th className="py-1.5 px-2 text-center" rowSpan={2}>Total<br />/{total}</th>
                    <th className="py-1.5 px-2 text-center text-emerald-700" rowSpan={2}>
                      {isCbc ? <>Percent<br />%</> : <>SBA<br />/10</>}
                    </th>
                    <th className="w-11" rowSpan={2} />
                  </tr>
                  <tr className="text-xs font-bold" style={{ color: 'var(--zt-text-muted)' }}>
                    {columns.map((c) => (
                      <th key={c.key} className="py-1 px-1 text-center align-bottom" title={c.label}>
                        <span className="block max-w-[64px] truncate mx-auto">{c.label}</span>
                        <span className="opacity-60">/{c.max}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pupils.map((p, idx) => {
                    const raw = rowTotal(p)
                    const converted = convertSheetMark(curriculum, raw, total)
                    const name = rowName(p, idx)
                    return (
                      <tr key={p.id} className="border-t theme-border align-middle">
                        <td className="py-1.5 pr-2 text-xs theme-text-secondary">{idx + 1}</td>
                        <td className="py-1.5 pr-2 sticky left-0" style={{ background: 'var(--zt-card)' }}>
                          <input type="text" value={p.name} maxLength={60} placeholder="Full name"
                            aria-label={`Pupil ${idx + 1} name`}
                            onChange={(e) => updatePupil(p.id, (row) => ({ ...row, name: e.target.value }))}
                            onFocus={(e) => { if (isStandInName(e.target.value)) e.target.select() }}
                            onBlur={() => nameRow(p.id)}
                            className="studio-input !py-1.5 text-sm min-w-[150px]" />
                        </td>
                        {columns.map((c) => {
                          const { problem } = readMark(p.marks?.[c.key], c.max)
                          const problemId = `mark-problem-${p.id}-${c.key}`
                          return (
                            <td key={c.key} className="py-1.5 px-0.5 text-center align-top">
                              <input type="text" inputMode="numeric" maxLength={6}
                                value={p.marks?.[c.key] ?? ''}
                                aria-label={`${p.name || `Pupil ${idx + 1}`} ${c.label}`}
                                aria-invalid={Boolean(problem)}
                                aria-describedby={problem ? problemId : undefined}
                                onChange={(e) => setMark(p.id, c.key, e.target.value, c.max)}
                                onBlur={() => nameRow(p.id)}
                                className={`studio-input !py-1.5 !px-1 text-sm text-center w-14 ${problem ? '!border-rose-600 !text-rose-700' : ''}`} />
                              {problem && (
                                <span id={problemId} className="block w-14 mx-auto text-xs leading-tight font-bold text-rose-700">{problem}</span>
                              )}
                            </td>
                          )
                        })}
                        <td className="py-1.5 px-2 text-center font-bold theme-text">{name ? raw : ''}</td>
                        <td className="py-1.5 px-2 text-center font-black text-emerald-700">
                          {name && hasMarks(p) ? converted : ''}
                        </td>
                        <td className="py-1.5 text-center">
                          <button type="button" onClick={() => removePupil(p.id)}
                            aria-label={`Remove ${p.name || `pupil ${idx + 1}`}`}
                            className="min-h-[44px] min-w-[44px] text-lg text-rose-600 hover:text-rose-700 font-black">×</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </fieldset>

          {/* ── Final combiner ── */}
          {isCbc ? (
            <section className="studio-card p-5">
              <h2 className="studio-display" style={{ fontSize: 18, margin: 0 }}>
                Combined SBA mark (Grades 4 + 5)
              </h2>
              <p className="text-xs mt-0.5 mb-3" style={{ color: 'var(--zt-text-muted)' }}>
                Enter a pupil's raw {subjectMeta?.label} total for each grade (out of {getSbaCbcGradeTotal(subject, 'G4')} and{' '}
                {getSbaCbcGradeTotal(subject, 'G5')}). SBA counts for {SBA_CBC_WEIGHT}% of the final mark; ECZ receives the raw
                scores by 31 January of the following year.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                {comboInput('g4', `Grade 4 /${comboMax('g4')}`)}
                {comboInput('g5', `Grade 5 /${comboMax('g5')}`)}
                <div className="rounded-xl px-4 py-2 font-black text-emerald-800 bg-emerald-50 border border-emerald-200">
                  Raw: {cbcFinal.raw} / {cbcFinal.max} · SBA share: {cbcFinal.weighted} / {SBA_CBC_WEIGHT}
                </div>
              </div>
            </section>
          ) : (
          <section className="studio-card p-5">
            <h2 className="studio-display" style={{ fontSize: 18, margin: 0 }}>
              Final SBA mark (entered in Grade 7)
            </h2>
            <p className="text-xs mt-0.5 mb-3" style={{ color: 'var(--zt-text-muted)' }}>
              The mark submitted on the ECZ portal is the sum of the three per-grade SBA marks. Enter a pupil's
              Grade 5, 6 and 7 marks (each out of 10) to get the final out of {SBA_MAX_FINAL_MARK}.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              {comboInput('g5', 'Grade 5 /10')}
              {comboInput('g6', 'Grade 6 /10')}
              {comboInput('g7', 'Grade 7 /10')}
              <div className="rounded-xl px-4 py-2 font-black text-emerald-800 bg-emerald-50 border border-emerald-200">
                Final: {finalMark} / {SBA_MAX_FINAL_MARK}
              </div>
            </div>
          </section>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear this sheet?"
        message="Every pupil and mark on this class sheet is removed. This cannot be undone."
        confirmLabel="Clear"
        variant="danger"
        onConfirm={clearAll}
        onCancel={() => setConfirmClear(false)}
      />
      {importOpen && (
        <Suspense fallback={null}>
          <ImportFromClassListModal uid={uid} onClose={() => setImportOpen(false)} onImport={onClassPicked} />
        </Suspense>
      )}
      {removed && (
        <UndoBar message={`${removed.name} removed.`} onUndo={undoRemove} onClose={() => setRemoved(null)} />
      )}
    </div>
  )
}
