/**
 * Mark Schedule studio — /teacher/generate/mark-schedule
 *
 * Pure client-side tool (no AI call, no usage meter): the teacher enters
 * pupils and per-subject marks, and the studio computes totals, class
 * positions (dense ranking — ties share a place) and suggested report
 * comments in a teacher's voice, with raw-marks and percentage views of
 * the same data. Outputs the official two-page document (schedule +
 * Report Comments Sheet) on screen and as DOCX/XLSX, plus per-pupil
 * report cards.
 *
 * The marks table shows LIVE Total / % / Position columns (computed via
 * shared/utils/markSchedule's rankPupils — the same maths the exports use), and
 * pupils can be imported straight from a Class Register class list
 * (ImportFromClassListModal): active learners fill the rows in register
 * order, rows the teacher already named are never wiped.
 *
 * Comments: each pupil row's comment input shows the suggestion as its
 * placeholder; typing replaces it, clearing falls back to the suggestion.
 *
 * A schedule that has never been saved is kept as a draft (Universal Draft
 * Manager). Once it is in My Library its address is ?gen=<id>: the library's
 * Edit button opens it here and every change saves over that same copy.
 *
 * A mark that cannot be right (above its maximum) stays as typed, in a red box. It is left out of the
 * totals, the saved schedule and the downloads until it is corrected.
 */

import { noteStudioItemMade } from '../../studioFeedback'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { SUBJECTS } from '../../../config/curriculum'
import { NO_MARK, buildSchedule, lastPositionOf, rankPupils, readMark, suggestComment } from '../../../shared/utils/markSchedule'
import { downloadMarkScheduleDocx } from '../../../engines/export-engine/markScheduleToDocx'
import { buildDownloadName } from '../../../utils/downloadFilename'
import { downloadMarkScheduleXlsx } from '../../../engines/export-engine/markScheduleToXlsx'
import { downloadReportCardsDocx } from '../../../engines/export-engine/reportCardsToDocx'
import { saveMarkScheduleGeneration, newGenerationId, isFreePlanTeacher } from '../../../utils/teacherLibraryService'
import { readActiveAssignmentSeed, resolveStudioSeed } from '../../../utils/activeAssignmentSeed'
import { curriculumSeedFromProfile } from '../../../utils/teacherDefaults'
import { listTeacherRegisters } from '../../../utils/classRegister'
import { formatClassGrade } from '../../../shared/schemas/classRegister'
import { useGenerationInUrl } from '../../../hooks/useGenerationInUrl'
import { useLibraryDocSave } from '../../../hooks/useLibraryDocSave'
import { clampInt } from '../../../utils/inputs.js'
import { Link } from 'react-router-dom'
import { Calculator, Users, Download, Plus } from 'lucide-react'
import MarkScheduleView from '../components/MarkScheduleView'
import {
  DEFAULT_MAX, classPickerSeed, currentMarksTerm, lastSubjects, nextTermOpensFor,
  periodFromClass, rememberSubjects, scheduleFromSaved, subjectsForClass, usableMarks, withPeriod,
} from '../lib/markScheduleStudioCore.js'
import StudioCurriculumSelector from '../../../shared/components/StudioCurriculumSelector'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import ImportFromClassListModal from'../../../shared/components/ImportFromClassListModal'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ActionMenu from '../../../shared/components/ActionMenu'
import { useToast } from '../../../shared/components/Toast'
import { useDraftManager } from '../../../hooks/draft/useDraftManager'
import { markScheduleDescriptor } from '../../../hooks/draft/descriptors/handBuilt'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import DraftRecoveryPrompt from '../../../shared/components/DraftRecoveryPrompt'
import DraftStatusIndicator from '../../../shared/components/DraftStatusIndicator'
import LibrarySaveStatus from '../../../shared/components/LibrarySaveStatus'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

// Combobox suggestions for the "Subjects and maximum marks" row. Both fields
// stay free-text (rendered as inputs backed by a <datalist>), so a teacher can
// pick a value from the dropdown OR type their own — picking is faster than
// typing, but nothing is locked to the list.
//
// The subject suggestions are exactly the CBC syllabus learning areas, shown
// in Title Case; what the teacher TYPES is kept verbatim (no forced
// uppercasing — the old `.toUpperCase()` on change is gone on purpose).
const SUBJECT_SUGGESTIONS = SUBJECTS.map((s) => s.label)
// Common out-of marks teachers set per subject. Not exhaustive — the field
// still accepts any 1–300 value typed by hand.
const MAX_MARK_SUGGESTIONS = [10, 15, 20, 25, 30, 40, 50, 60, 70, 75, 80, 100]

let rowSeq = 0
const newPupil = () => ({ id: `p${Date.now()}-${rowSeq += 1}`, name: '', marks: {}, comment: '' })
/** 30.299999999999997 is 30.3. */
const tidy = (total) => (total === null ? null : Math.round(total * 100) / 100)
const blankPupils = (n) => Array.from({ length: n }, () => newPupil())

/**
 * Class Register grade scheme ('4' | 'form-1' | 'nursery') → the studio's
 * wire code + human label. Digits map to G-codes, 'form-N' to F-codes;
 * anything else (nursery/reception/baby/middle) returns null so the
 * schedule header's grade is left untouched.
 */
function registerGradeToWire(grade) {
  const g = String(grade ?? '').trim()
  if (/^\d+$/.test(g)) return { grade: `G${g}`, gradeLabel: formatClassGrade(g) }
  const m = g.match(/^form-(\d+)$/i)
  if (m) return { grade: `F${m[1]}`, gradeLabel: formatClassGrade(g) }
  return null
}

export default function MarkScheduleStudio() {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const toast = useToast()
  const uid = currentUser?.uid

  const freshHeader = () => {
    const now = currentMarksTerm()
    return {
      school: userProfile?.school || userProfile?.schoolName || '',
      grade: 'G4',
      ...now,
      nextTermOpens: nextTermOpensFor(now.year, now.term),
    }
  }
  const [header, setHeader] = useState(freshHeader)
  const [subjects, setSubjects] = useState(() => subjectsForClass(''))
  // The subject row still follows the class picked. False once the teacher
  // changes it, and for a restored or opened schedule.
  const subjectsFollowRef = useRef(true)
  const [pupils, setPupils] = useState(() => blankPupils(5))
  const [mode, setMode] = useState('marks')
  // Standardized curriculum selection (curriculum → grade; the marks grid
  // keeps its own per-column subjects, so the selector's subject step is off).
  // It reads its seed once, so putting another class on it is a new key.
  const [curr, setCurr] = useState({})
  const [picker, setPicker] = useState(() => {
    const seed = resolveStudioSeed({
      activeSeed: readActiveAssignmentSeed(uid),
      profileSeed: curriculumSeedFromProfile(userProfile),
    })
    return { key: 0, seed: seed?.grade ? classPickerSeed(seed.grade, seed.curriculum) : null }
  })
  const showClass = (grade, curriculum) => setPicker(({ key }) => ({ key: key + 1, seed: classPickerSeed(grade, curriculum) }))
  const [confirmClear, setConfirmClear] = useState(false)
  // Class Register import: the teacher's registers (null until the lazy
  // fire-and-forget fetch lands — silent on failure, the modal refetches).
  const [registers, setRegisters] = useState(null)
  const [importOpen, setImportOpen] = useState(false)

  // The saved copy in My Library, and the id a new schedule is first saved
  // under. Each new schedule gets its own.
  const [searchParams] = useSearchParams()
  const openGenId = searchParams.get('gen') || ''
  const openedRef = useRef('') // the saved schedule on screen, by its address
  const [generationId, setGenerationId] = useState(null)
  const [newDocId, setNewDocId] = useState(newGenerationId)
  const showDocument = (id) => {
    setGenerationId(id)
    setNewDocId(newGenerationId())
  }

  // Universal Draft Manager: recovery for a schedule that is not in My Library
  // yet. An opened one is kept by useLibraryDocSave below.
  const { featureFlags } = usePlatformSettings().settings
  const draft = useDraftManager({
    studioId: 'mark_schedule',
    uid,
    draftId: 'mark_schedule-current',
    descriptor: markScheduleDescriptor,
    state: { header, subjects, pupils, mode, generationId, newDocId },
    enabled: Boolean(uid && !openGenId && !openedRef.current && featureFlags?.universalDrafts !== false),
    onRestore: (p) => {
      subjectsFollowRef.current = false
      if (p.header) {
        setHeader((h) => ({ ...h, ...p.header }))
        if (p.header.gradeLabel) showClass(p.header.grade, p.header.curriculum)
      }
      if (Array.isArray(p.subjects) && p.subjects.length) setSubjects(p.subjects)
      if (Array.isArray(p.pupils) && p.pupils.length) setPupils(p.pupils)
      if (p.mode) setMode(p.mode)
      showDocument(p.generationId || null)
      if (p.newDocId) setNewDocId(p.newDocId)
      library.adopt({ saved: Boolean(p.generationId) })
    },
  })

  const setH = (field, value) => setHeader((h) => ({ ...h, [field]: value }))

  // Feed the standardized selector's grade into the schedule header. Grade
  // keeps BOTH shapes: `grade` ('G5'/'F1') is the wire code the download names
  // and legacy consumers use, `gradeLabel` ('Grade 5'/'Form 1') is the human
  // label the headings prefer (so Form picks don't print "GRADE F1"). Only
  // overwrite once the selector yields a value so the default grade isn't
  // wiped beforehand. (The selector's subject step is hidden here — the old
  // header.subject write was dead: nothing ever read it.)
  const pupilsRef = useRef(pupils)
  pupilsRef.current = pupils
  useEffect(() => {
    if (!curr.grade) return
    const picked = { grade: curr.grade, gradeLabel: curr.gradeLabel || '', curriculum: curr.curriculumMode || 'cbc' }
    setHeader((h) => (Object.keys(picked).every((k) => h[k] === picked[k]) ? h : { ...h, ...picked }))
    // The class's own subjects, while nothing has been marked under others.
    if (!subjectsFollowRef.current || pupilsRef.current.some((p) => Object.keys(p.marks || {}).length)) return
    setSubjects(lastSubjects(uid, curr.grade, window.localStorage) || subjectsForClass(curr.grade, curr.curriculumMode))
  }, [curr.grade, curr.gradeLabel, curr.curriculumMode, uid])

  // Lazy learner-count badge for the Import button: fire-and-forget, silent
  // on failure (the modal does its own fetch if this one never landed).
  useEffect(() => {
    if (!uid) return undefined
    let on = true
    listTeacherRegisters(uid)
      .then((list) => { if (on) setRegisters(list) })
      .catch(() => {})
    return () => { on = false }
  }, [uid])
  const learnerTotal = useMemo(
    () => (Array.isArray(registers)
      ? registers.reduce((n, r) => n + (Number(r.learnerCount) || 0), 0)
      : 0),
    [registers],
  )

  /* ── subjects ── */
  function updateSubject(key, field, value) {
    subjectsFollowRef.current = false
    setSubjects((list) => list.map((s) => (s.key === key ? { ...s, [field]: value } : s)))
  }
  function addSubject() {
    subjectsFollowRef.current = false
    setSubjects((list) => [...list, { key: `s${Date.now()}`, label: `SUBJECT ${list.length + 1}`, max: list[list.length - 1]?.max || DEFAULT_MAX }])
  }
  function removeSubject(key) {
    subjectsFollowRef.current = false
    setSubjects((list) => (list.length > 1 ? list.filter((s) => s.key !== key) : list))
  }

  /* ── pupils ── */
  function updatePupil(id, updater) {
    setPupils((list) => list.map((p) => (p.id === id ? updater(p) : p)))
  }
  // What is typed is what stays in the box, too high or not (see readMark).
  function setMark(id, subjectKey, typed) {
    updatePupil(id, (p) => {
      const marks = { ...p.marks }
      if (typed === '') delete marks[subjectKey]
      else marks[subjectKey] = typed
      return { ...p, marks }
    })
  }
  const addPupils = (n) => setPupils((list) => [...list, ...blankPupils(n)])
  const removePupil = (id) => setPupils((list) => list.filter((p) => p.id !== id))

  /**
   * Apply a Class Register import: active learners become pupil rows in
   * register order. REPLACES rows with no name, APPENDS after existing named
   * rows — typed data is never wiped. The school and the class are filled in
   * only where the teacher hasn't set them. "Set" means a class with pupils in
   * it: a class picked with nobody named yet gives way to the one brought in.
   */
  const termChosenRef = useRef(false)
  const choosePeriod = (patch) => {
    termChosenRef.current = true
    setHeader((h) => withPeriod(h, patch))
  }
  function applyImport({ register, entries }) {
    setImportOpen(false)
    if (!entries.length) {
      toast.info(`"${register.className}" has no active learners yet — add learners in the Class Register first.`)
      return
    }
    const kept = pupils.filter((p) => p.name.trim())
    const seen = new Set(kept.map((p) => p.id))
    const imported = entries
      .map((e) => ({ id: `p-${e.id}`, name: e.fullName || '', marks: {}, comment: '' }))
      .filter((p) => !seen.has(p.id)) // re-importing the same class never duplicates rows
    setPupils([...kept, ...imported])

    const wire = registerGradeToWire(register.grade)
    if (wire && (!kept.length || !curr.grade)) {
      setHeader((h) => ({ ...h, ...wire }))
      showClass(wire.grade, curr.curriculumMode)
    }
    setHeader((h) => {
      const next = String(h.school || '').trim() || !register.school ? h : { ...h, school: register.school }
      return termChosenRef.current || kept.length ? next : withPeriod(next, periodFromClass(register, currentMarksTerm()))
    })
    toast.success(`Imported ${imported.length} learner${imported.length === 1 ? '' : 's'} from ${register.className}.`)
  }

  /* ── derived schedule ── */
  const named = useMemo(() => pupils.filter((p) => p.name.trim()), [pupils])

  // Live Total / % / Position columns for the marks table — the same
  // rankPupils maths the exports use (dense ranking, ties share a place).
  const maxTotal = useMemo(
    () => subjects.reduce((sum, s) => sum + (Number(s.max) || 0), 0),
    [subjects],
  )
  // Marks that cannot be right (above the maximum) are counted nowhere, and a
  // pupil with no marks at all is not ranked.
  const { usable, toFix } = useMemo(() => usableMarks(named, subjects), [named, subjects])
  const rankedById = useMemo(
    () => new Map(rankPupils(usable, subjects).map((p) => [p.id, { ...p, total: tidy(p.total) }])),
    [usable, subjects],
  )

  // Suggested comment per row (placeholder text) follows live ranking.
  const suggestions = useMemo(() => {
    const ranked = rankPupils(usable, subjects)
    const last = lastPositionOf(ranked)
    return Object.fromEntries(ranked.map((p) => [p.id, suggestComment(p, subjects, last)]))
  }, [usable, subjects])

  const artifact = useMemo(() => {
    if (!named.length) return null
    const completed = buildSchedule(usable, subjects)
    // Print order = entry order (SN follows the class register, like the
    // real schedules), positions already computed from totals.
    const byId = new Map(completed.map((p) => [p.id, p]))
    return {
      schemaVersion: 'mark-schedule-1.0',
      header,
      subjects,
      pupils: usable.map((p, i) => ({ ...byId.get(p.id), total: tidy(byId.get(p.id).total), sn: i + 1 })),
      // Kept beside the schedule, so the red boxes are there when it is opened
      // again. Nothing prints or counts them.
      ...(toFix.length ? { marksToFix: toFix } : {}),
    }
  }, [named, usable, toFix, subjects, header])

  /* ── My Library ── */
  const library = useLibraryDocSave({
    doc: artifact,
    docId: generationId,
    newDocId,
    write: (id, doc, newId) => saveMarkScheduleGeneration({ uid, existingId: id, newId, artifact: doc }),
    onSaved: (id, { created }) => {
      if (!subjectsFollowRef.current) rememberSubjects(uid, header.grade, subjects, window.localStorage)
      if (!created) return
      noteStudioItemMade('mark_schedule')
      openedRef.current = id
      setGenerationId(id)
      rememberGeneration(id)
    },
    // My Library has it all now, so the draft would only offer it a second time.
    onSettled: (id, { created, onScreen }) => {
      const done = created && onScreen ? draft.clear() : draft.clearMatching((p) => p.newDocId === id)
      done.catch(() => {})
    },
  })

  const { restoring, rememberGeneration, forgetGeneration } = useGenerationInUrl({
    tool: 'mark_schedule',
    uid,
    onRestore: (output, gen) => {
      // Admins can read any teacher's document; saving over it is not for here.
      if (gen.ownerUid && gen.ownerUid !== uid) { forgetGeneration(); return }
      library.flush()
      const saved = scheduleFromSaved(output)
      openedRef.current = gen.id
      subjectsFollowRef.current = false
      setHeader(saved.header)
      setSubjects(saved.subjects)
      setPupils(saved.pupils)
      showClass(saved.header.grade, saved.header.curriculum)
      showDocument(gen.id)
      setOpenFailed(false)
      library.adopt()
    },
  })

  // An address that names a schedule we could not open says so.
  const [openFailed, setOpenFailed] = useState(false)
  const askedForRef = useRef(openGenId)
  useEffect(() => {
    if (openGenId) { askedForRef.current = openGenId; return }
    // The studio's own menu link leads here without an address: a new schedule.
    if (openedRef.current) startFresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openGenId])
  useEffect(() => {
    if (restoring || !askedForRef.current) return
    if (openedRef.current !== askedForRef.current) setOpenFailed(true)
    askedForRef.current = ''
  }, [restoring])

  function startFresh() {
    library.flush()
    openedRef.current = ''
    forgetGeneration()
    // The class picker keeps its choice, so the header and subjects keep it too.
    const grade = curr.grade
      ? { grade: curr.grade, gradeLabel: curr.gradeLabel || '', curriculum: curr.curriculumMode || 'cbc' }
      : {}
    setHeader({ ...freshHeader(), ...grade })
    setSubjects((curr.grade && lastSubjects(uid, curr.grade, window.localStorage)) || subjectsForClass(curr.grade, curr.curriculumMode))
    subjectsFollowRef.current = true
    termChosenRef.current = false
    setPupils(blankPupils(5))
    setMode('marks')
    setOpenFailed(false)
    showDocument(null)
    library.adopt()
  }

  function clearAll() {
    const wasSaved = library.hasCopy
    startFresh()
    if (!wasSaved) draft.clear().catch(() => {})
    setConfirmClear(false)
    toast.info(wasSaved ? 'Starting a new schedule. The last one is in My Library.' : 'Cleared. Starting a fresh schedule.')
  }

  async function onSaveToLibrary() {
    if (!artifact) return
    const update = Boolean(generationId)
    try {
      await library.save()
      toast.success(update ? 'Your changes are saved.' : 'Saved in My Library.')
    } catch (err) {
      console.error('[MarkScheduleStudio] save failed', err)
      toast.error('Could not save to My Library. Check your connection and try again.')
    }
  }

  async function onExportDocx() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'mark_schedule' })) return
    if (!artifact || toFix.length) return
    const name = buildDownloadName({ docType: 'Mark Schedule', grade: header.grade, term: header.term, year: header.year })
    try {
      await downloadMarkScheduleDocx(artifact, name, { mode, attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
      toast.success('Mark schedule downloaded.')
    } catch (err) {
      console.error('[MarkScheduleStudio] docx export failed', err)
      toast.error('Could not build the Word file. Please try again.')
    }
  }

  async function onExportXlsx() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'mark_schedule' })) return
    if (!artifact || toFix.length) return
    const name = buildDownloadName({ docType: 'Mark Schedule', grade: header.grade, term: header.term, year: header.year, ext: 'xlsx' })
    try {
      await downloadMarkScheduleXlsx(artifact, name)
      toast.success('Excel workbook downloaded — totals and positions stay live when you edit marks.')
    } catch (err) {
      console.error('[MarkScheduleStudio] xlsx export failed', err)
      toast.error('Could not build the Excel file. Please try again.')
    }
  }

  async function onExportReportCards() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'mark_schedule' })) return
    if (!artifact || toFix.length) return
    const name = buildDownloadName({ docType: 'Report Cards', grade: header.grade, term: header.term, year: header.year })
    try {
      await downloadReportCardsDocx(artifact, name, { attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
      toast.success(`Report cards downloaded — one page per pupil (${artifact.pupils.length}).`)
    } catch (err) {
      console.error('[MarkScheduleStudio] report cards export failed', err)
      toast.error('Could not build the report cards. Please try again.')
    }
  }

  const exportDisabledReason = toFix.length
    ? 'Correct the marks in red first'
    : 'Add pupils and marks first'

  return (
    <div className="studio-page">
      <SeoHelmet title="Mark schedule" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow="Class administration"
          title="Mark Schedule Studio"
          subtitle="Marks in — positions and comments out. Enter each pupil's marks once; totals, class positions and report comments are calculated for you."
          icon={Calculator}
        />

        {restoring && (
          <p role="status" className="studio-card p-5 text-sm font-bold">Opening your mark schedule…</p>
        )}
        <div className="space-y-6" hidden={restoring}>
          {openFailed && (
            <p role="alert" className="studio-card p-4 text-sm font-bold" style={{ color: 'var(--danger-fg)' }}>
              That mark schedule did not open. Check your connection, then open it again from{' '}
              <Link to="/teacher/library" className="underline">My Library</Link>.
            </p>
          )}
          {!openGenId && <DraftRecoveryPrompt {...draft} label="mark schedule" />}
          {/* ── Class details ── */}
          <section className="studio-card p-5 space-y-4">
            {/* Segmented curriculum row on top (CBC pre-selected so the grade
                cascade is live immediately), then Class/Grade | Term | Year on
                one row ≥640px. The selector renders `display: contents` so its
                two children (toggle row + grade field) sit directly in this
                grid — the toggle spans the full row, the grade takes column 1. */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StudioCurriculumSelector
                key={picker.key}
                value={picker.seed}
                curriculumPickerVariant="segmented"
                defaultCurriculumMode="cbc"
                showSubject={false}
                showTopicSubtopic={false}
                onChange={setCurr}
                className="contents [&>*+*]:!mt-0 sm:[&>*:first-child]:col-span-3"
              />
              <div>
                <label className="studio-label">Term</label>
                <select value={String(header.term)} aria-label="Term" onChange={(e) => choosePeriod({ term: Number(e.target.value) })} className="studio-input">
                  {[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label">Year</label>
                <input type="text" value={header.year} maxLength={4}
                  aria-label="Year" onChange={(e) => choosePeriod({ year: e.target.value.replace(/[^\d]/g, '') })}
                  className="studio-input" />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="studio-label">School</label>
                <input type="text" value={header.school} maxLength={120}
                  onChange={(e) => setH('school', e.target.value)}
                  placeholder="School name" className="studio-input" />
              </div>
              <div>
                <label className="studio-label" htmlFor="ms-next-term">Next term opens (printed on report cards, optional)</label>
                <input id="ms-next-term" type="text" value={header.nextTermOpens || ''} maxLength={40}
                  onChange={(e) => setH('nextTermOpens', e.target.value)}
                  placeholder="e.g. Monday 12th January 2027" className="studio-input" />
              </div>
            </div>

            {/* Subjects + max marks */}
            <div>
              <label className="studio-label">Subjects and maximum marks</label>
              <p className="text-xs mb-1.5" style={{ color: 'var(--zt-text-muted)' }}>
                These follow the class you pick. Change any name or out-of mark, or type your own.
              </p>
              {/* Shared option lists for the comboboxes below — a teacher chooses
                  from the dropdown or keeps typing (both fields stay free-text). */}
              <datalist id="markschedule-subject-options">
                {SUBJECT_SUGGESTIONS.map((label) => <option key={label} value={label} />)}
              </datalist>
              <datalist id="markschedule-marks-options">
                {MAX_MARK_SUGGESTIONS.map((m) => <option key={m} value={m} />)}
              </datalist>
              <div className="flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <div key={s.key} className="flex items-center gap-1.5 rounded-xl border theme-border bg-white px-2 py-1.5">
                    <input
                      type="text"
                      list="markschedule-subject-options"
                      value={s.label}
                      maxLength={20}
                      aria-label="Subject name"
                      onChange={(e) => updateSubject(s.key, 'label', e.target.value)}
                      className="w-40 text-xs font-bold outline-none bg-transparent"
                    />
                    <span className="text-xs theme-text-secondary">/</span>
                    <input
                      type="number"
                      list="markschedule-marks-options"
                      min={1}
                      max={300}
                      value={s.max}
                      aria-label="Maximum marks"
                      onChange={(e) => updateSubject(s.key, 'max', clampInt(e.target.value, 1, 300))}
                      className="w-14 text-xs font-bold outline-none text-center bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => removeSubject(s.key)}
                      disabled={subjects.length <= 1}
                      aria-label={`Remove ${s.label}`}
                      className="text-rose-500 hover:text-rose-700 disabled:opacity-30 text-sm font-black px-1"
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button type="button" onClick={addSubject} className="studio-btn-ghost text-xs">
                  + Add subject
                </button>
              </div>
            </div>
          </section>

          {/* ── Pupils & marks ── */}
          <section className="studio-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="m-0 text-[15px] font-bold">Pupils and marks</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--zt-text-muted)' }}>
                  {named.length} pupil{named.length === 1 ? '' : 's'} entered · rows without a name are
                  ignored · positions update as you type — ties share a position
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="studio-btn-primary text-xs inline-flex items-center gap-1.5"
                >
                  <Users size={14} aria-hidden="true" />
                  Import from Class List{learnerTotal > 0 ? ` · ${learnerTotal}` : ''}
                </button>
                <button type="button" onClick={() => addPupils(1)} className="studio-btn-ghost text-xs inline-flex items-center gap-1">
                  <Plus size={13} aria-hidden="true" />
                  Add pupil
                </button>
                <button type="button" onClick={() => addPupils(5)} className="studio-btn-ghost text-xs inline-flex items-center gap-1">
                  <Plus size={13} aria-hidden="true" />
                  Add 5
                </button>
                <button type="button" onClick={() => setConfirmClear(true)} className={`studio-btn-ghost text-xs${generationId ? '' : ' text-rose-700'}`}>
                  {generationId ? 'New schedule' : 'Clear all'}
                </button>
              </div>
            </div>

            {toFix.length > 0 && (
              <p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                {toFix.length === 1 ? '1 mark in red needs' : `${toFix.length} marks in red need`} correcting.{' '}
                {toFix.length === 1 ? 'It is' : 'They are'} not counted, and downloads wait until {toFix.length === 1 ? 'it is' : 'they are'} right.
                If the test was out of more, raise the maximum above.
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[860px]">
                <thead>
                  <tr className="text-left text-[11px] font-black uppercase tracking-wide" style={{ color: 'var(--zt-text-muted)' }}>
                    <th className="py-1.5 pr-2 w-8">SN</th>
                    <th className="sticky left-0 z-10 min-w-[9rem] py-1.5 pr-2 sm:min-w-[14rem]" style={{ background: 'var(--zt-card)' }}>Pupil's name</th>
                    {subjects.map((s) => (
                      <th key={s.key} className="py-1.5 px-1 text-center">{s.label || '—'} /{s.max}</th>
                    ))}
                    <th className="py-1.5 px-2 text-center">Total /{maxTotal}</th>
                    <th className="py-1.5 px-2 text-center">%</th>
                    <th className="py-1.5 px-2 text-center">Pos</th>
                    <th className="py-1.5 pl-2">Comment (optional — suggestion shown)</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {pupils.map((p, idx) => {
                    const ranked = rankedById.get(p.id) || null
                    const percent = ranked?.position && maxTotal > 0 ? Math.round((ranked.total / maxTotal) * 100) : null
                    return (
                      <tr key={p.id} className="border-t theme-border align-middle">
                        <td className="py-1.5 pr-2 text-xs theme-text-secondary">{idx + 1}</td>
                        {/* Stays in view while the marks move sideways, two
                            lines tall so a full name can be read on a phone. */}
                        <td className="sticky left-0 z-10 py-1.5 pr-2" style={{ background: 'var(--zt-card)' }}>
                          <textarea
                            rows={2}
                            value={p.name}
                            maxLength={60}
                            placeholder="Full name"
                            aria-label={`Pupil ${idx + 1} name`}
                            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
                            onChange={(e) => updatePupil(p.id, (row) => ({ ...row, name: e.target.value.replace(/\s*\n\s*/g, ' ') }))}
                            className="studio-input !px-2 !py-1 text-[13px] leading-tight block resize-none"
                          />
                        </td>
                        {subjects.map((s) => {
                          const problem = readMark(p.marks?.[s.key], s.max).error
                          const errorId = problem ? `mark-error-${p.id}-${s.key}` : undefined
                          return (
                            <td key={s.key} className="py-1.5 px-1 text-center">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                maxLength={7}
                                value={p.marks?.[s.key] ?? ''}
                                aria-label={`${p.name || `Pupil ${idx + 1}`} ${s.label} mark`}
                                onChange={(e) => setMark(p.id, s.key, e.target.value)}
                                aria-invalid={problem ? true : undefined}
                                aria-describedby={errorId}
                                className={`studio-input !py-1.5 !px-1 text-sm text-center w-16${problem ? ' ring-2 ring-rose-500' : ''}`}
                              />
                              {problem && (
                                <span id={errorId} className="mt-0.5 block whitespace-nowrap text-[11px] font-bold" style={{ color: 'var(--danger-fg)' }}>
                                  {problem}
                                </span>
                              )}
                            </td>
                          )
                        })}
                        {/* Live computed columns — visually distinct from the inputs. */}
                        <td data-testid={`pupil-total-${idx}`} className="py-1.5 px-2 text-center font-bold tabular-nums" style={{ background: 'var(--zt-surface)' }}>
                          {ranked?.total ?? NO_MARK}
                        </td>
                        <td data-testid={`pupil-percent-${idx}`} className="py-1.5 px-2 text-center font-bold tabular-nums" style={{ background: 'var(--zt-surface)' }}>
                          {percent == null ? NO_MARK : `${percent}%`}
                        </td>
                        <td data-testid={`pupil-pos-${idx}`} className="py-1.5 px-2 text-center font-bold tabular-nums" style={{ background: 'var(--zt-surface)' }}>
                          {ranked?.position ?? NO_MARK}
                        </td>
                        <td className="py-1.5 pl-2">
                          <input
                            type="text"
                            value={p.comment}
                            maxLength={160}
                            placeholder={p.name.trim() ? (suggestions[p.id] || '') : '—'}
                            aria-label={`${p.name || `Pupil ${idx + 1}`} comment`}
                            onChange={(e) => updatePupil(p.id, (row) => ({ ...row, comment: e.target.value }))}
                            className="studio-input !py-1.5 text-xs min-w-[220px]"
                          />
                        </td>
                        <td className="py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => removePupil(p.id)}
                            aria-label={`Remove ${p.name || `pupil ${idx + 1}`}`}
                            className="text-rose-500 hover:text-rose-700 font-black"
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Document preview ── */}
          <section className="studio-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="m-0 text-[15px] font-bold">Your mark schedule</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--zt-text-muted)' }}>
                  Positions update as you type — ties share a position.
                </p>
              </div>
              <div className="flex gap-2 flex-wrap items-center">
                {generationId
                  ? <LibrarySaveStatus state={library.state} />
                  : <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} online={draft.online} />}
                <div className="inline-flex gap-1 rounded-full bg-white border theme-border p-1" role="group" aria-label="Schedule view">
                  {[['marks', 'Raw marks'], ['percent', 'Percentages']].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMode(key)}
                      aria-pressed={mode === key}
                      className={`rounded-full px-3 py-1.5 text-xs font-black transition-all ${
                        mode === key ? 'theme-accent-fill theme-on-accent' : 'theme-text-muted hover:theme-text'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onSaveToLibrary}
                  disabled={!artifact || library.state === 'saving' || library.state === 'waiting' || (generationId && !library.dirty)}
                  className="studio-btn-primary disabled:opacity-50"
                >
                  {library.state === 'saving' ? 'Saving…' : generationId ? (library.dirty ? 'Save changes' : 'Saved') : 'Save to My Library'}
                </button>
                <ActionMenu
                  label="Download"
                  icon={Download}
                  caret
                  ariaLabel="Download"
                  buttonClassName="studio-btn-ghost"
                  items={[
                    {
                      label: 'Excel (live formulas)',
                      onSelect: onExportXlsx,
                      disabled: !artifact || toFix.length > 0,
                      disabledReason: exportDisabledReason,
                    },
                    {
                      label: 'Word (landscape)',
                      onSelect: onExportDocx,
                      disabled: !artifact || toFix.length > 0,
                      disabledReason: exportDisabledReason,
                    },
                    {
                      label: 'Report cards (.docx)',
                      onSelect: onExportReportCards,
                      disabled: !artifact || toFix.length > 0,
                      disabledReason: exportDisabledReason,
                    },
                  ]}
                />
              </div>
            </div>
            {generationId && (
              <p className="text-xs mb-3 -mt-2" style={{ color: 'var(--zt-text-muted)' }}>
                In your library — <Link to={`/teacher/library/${generationId}`} className="font-bold underline">open the saved copy</Link>.
              </p>
            )}

            {artifact ? (
              <MarkScheduleView schedule={artifact} mode={mode} />
            ) : (
              <div className="rounded-xl border border-dashed theme-border theme-bg-subtle py-14 text-center text-sm" style={{ color: 'var(--zt-text-muted)' }}>
                Add pupils and their marks above — the schedule builds itself here as you type.
              </div>
            )}
          </section>
        </div>
      </div>

      {importOpen && (
        <ImportFromClassListModal
          uid={uid}
          registers={registers}
          onClose={() => setImportOpen(false)}
          onImport={applyImport}
        />
      )}

      <ConfirmDialog
        open={confirmClear}
        title={library.hasCopy ? 'Start a new mark schedule?' : 'Clear the whole schedule?'}
        message={library.hasCopy
          ? 'This one stays in My Library. You can open it again from there.'
          : 'Every pupil, mark and comment is removed, and the saved draft is deleted. This cannot be undone.'}
        confirmLabel={library.hasCopy ? 'Start new' : 'Clear everything'}
        variant={library.hasCopy ? 'primary' : 'danger'}
        onConfirm={clearAll}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  )
}
