/**
 * Record of Work studio — /teacher/generate/record-of-work
 *
 * Pure client-side tool (no AI call, no usage meter). The record of
 * work is the statutory weekly log of what was ACTUALLY taught — head
 * teachers check it against the scheme of work — so the studio builds
 * one FROM a saved scheme: pick a scheme from the library and every
 * week arrives prefilled with its planned work; the teacher then edits
 * the log, marks coverage, and adds remarks as the term progresses.
 * Teachers without a saved scheme can start blank.
 *
 * Outputs the official document (WEEK | WEEK ENDING | TOPIC | SUB-TOPIC |
 * WORK DONE | REMARKS, plus the checked-by signature block) on screen
 * and as landscape DOCX, and saves to the library's Records of Work
 * section.
 */

import { noteStudioItemMade } from '../../studioFeedback'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { TEACHER_GRADES, TEACHER_SUBJECTS } from '../../../utils/teacherTools'
import { useCurriculumOptions } from '../../../hooks/useCurriculumOptions'
import { COVERAGE_OPTIONS, blankRecordWeek, buildRecordWeeks, coverageSummary, printedWorkDone, withWorkDone } from '../../../shared/utils/recordOfWork'
import { getTermWeeks, getCurrentForecastWeek } from '../../../utils/moeCalendar'
import { buildRecordOfWorkFromPlan, restoreRecordFromGeneration, fillWeekEndingsFromCalendar, weekEndingPlaceholder, recordWeekHasContent } from '../lib/recordOfWorkPlanning'
import { buildSchemePickerOptions } from '../../../shared/utils/schemePicker'
import { currentWeekForRecord, weekComparisonStatus, WEEK_STATUS_META, recordAttentionSummary } from '../../../utils/recordOfWorkStatus'
import { weekWithVarianceField, weekHasVariance } from '../lib/recordOfWorkVariance'
import { readActiveAssignmentSeed, resolveStudioSeed } from '../../../utils/activeAssignmentSeed'
import { curriculumSeedFromProfile } from '../../../utils/teacherDefaults'
import { subjectLabel as subjectLabelForSlug } from '../../../shared/utils/paperTaxonomy'
import { studioLabelToKbGrade } from '../../../shared/utils/curriculumSelectorConstants'
import { findSavedRecord, isOtherRecordClass, recordsToOffer } from '../../../shared/utils/recordLookup'
import { buildDownloadName } from '../../../utils/downloadFilename'
import {
  listMyGenerations, titleForGeneration, saveRecordOfWorkGeneration, isFreePlanTeacher, getGeneration,
  newGenerationId,
} from '../../../utils/teacherLibraryService'
import { useLibraryDocSave } from '../../../hooks/useLibraryDocSave'
import RecordOfWorkView from '../components/RecordOfWorkView'
import { ChartNoAxesColumnIncreasing } from 'lucide-react'
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { useDraftManager } from '../../../hooks/draft/useDraftManager'
import { recordOfWorkDescriptor } from '../../../hooks/draft/descriptors/handBuilt'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import DraftRecoveryPrompt from '../../../shared/components/DraftRecoveryPrompt'
import DraftStatusIndicator from '../../../shared/components/DraftStatusIndicator'
import ListTextarea from '../../../shared/components/ListTextarea'
import LibrarySaveStatus from '../../../shared/components/LibrarySaveStatus'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'

const SUBJECT_LABEL = Object.fromEntries(
  TEACHER_SUBJECTS.filter((s) => s.value).map((s) => [s.value, s.label]),
)

// Theme colours, so the week labels read in Night as well.
const STATUS_TONE = {
  good: { background: 'var(--success-bg)', borderColor: 'transparent', color: 'var(--success-fg)' },
  warn: { background: 'var(--warning-bg)', borderColor: 'transparent', color: 'var(--warning-fg)' },
  bad: { background: 'var(--danger-bg)', borderColor: 'transparent', color: 'var(--danger-fg)' },
  info: { background: 'var(--info-bg)', borderColor: 'transparent', color: 'var(--info-fg)' },
  plain: { background: 'var(--zt-surface)', borderColor: 'var(--zt-border)', color: 'var(--zt-text-muted)' },
}

export default function RecordOfWorkStudio() {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const toast = useToast()
  const uid = currentUser?.uid

  const [searchParams, setSearchParams] = useSearchParams()

  // What a new record starts with, and what Clear all goes back to: the class
  // and subject named in the address or on the Teaching Profile, and the term
  // and year of the School Calendar. A class nobody has named stays blank.
  const freshHeader = () => {
    const fw = getCurrentForecastWeek()
    const linked = { grade: searchParams.get('grade') || '', subject: searchParams.get('subject') || '' }
    const seed = resolveStudioSeed({
      urlSeed: linked,
      activeSeed: readActiveAssignmentSeed(uid),
      profileSeed: curriculumSeedFromProfile(userProfile),
    }) || {}
    const term = Number(searchParams.get('term'))
    return {
      school: userProfile?.school || userProfile?.schoolName || '',
      teacherName: userProfile?.displayName || '',
      grade: seed.grade ? studioLabelToKbGrade(seed.grade) : '',
      subject: seed.subject ? SUBJECT_LABEL[seed.subject] || subjectLabelForSlug(seed.subject) || seed.subject : '',
      term: term >= 1 && term <= 3 ? term : fw?.termNumber || 1,
      year: searchParams.get('year') || String(fw?.year || new Date().getFullYear()),
    }
  }
  const [header, setHeader] = useState(freshHeader)
  const [weeks, setWeeks] = useState(() => [blankRecordWeek(1)])

  // Scheme source picker.
  const [schemes, setSchemes] = useState([])
  const [schemesStatus, setSchemesStatus] = useState('loading')
  const [schemeId, setSchemeId] = useState('')
  // The picker shows only this record's grade/subject unless the teacher asks
  // to see every scheme.
  const [showAllSchemes, setShowAllSchemes] = useState(false)
  // Lesson plans — used to pre-fill each week's planned topic when building the
  // term from the School Calendar.
  const [plans, setPlans] = useState([])
  const [forecasts, setForecasts] = useState([])
  // The teacher's saved records, so one class never ends up with two by accident.
  const [savedRecords, setSavedRecords] = useState([])
  // The class and term the teacher chose to start a second record for.
  const [secondRecordFor, setSecondRecordFor] = useState('')

  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmReplace, setConfirmReplace] = useState(false)
  // The rows the last scheme build produced, by identity: while they are still
  // untouched, building from another scheme loses nothing and needs no question.
  const builtWeeksRef = useRef(null)
  const [generationId, setGenerationId] = useState(null)
  // The id a new record is first saved under. Each new record gets its own.
  const [newDocId, setNewDocId] = useState(newGenerationId)
  const showDocument = (id) => {
    setGenerationId(id)
    setNewDocId(newGenerationId())
  }

  // ── open an existing record by id (?gen=…&week=N; older links say ?id=) ────
  // The stored record is authoritative — its header replaces the calendar/
  // profile defaults entirely. The route id is never trusted as proof of
  // access: the Firestore read itself is owner-gated, and a denied/missing read
  // surfaces the same safe not-found state (no metadata leak).
  const openRecordId = searchParams.get('gen') || searchParams.get('id') || ''
  const openWeekParam = Number(searchParams.get('week'))
  const [openState, setOpenState] = useState(openRecordId ? 'loading' : 'idle') // idle|loading|error
  const [openRetry, setOpenRetry] = useState(0)
  const [highlightWeek, setHighlightWeek] = useState(null)
  const loadedIdRef = useRef('')

  const artifact = useMemo(() => {
    const filled = weeks.filter((w) => w.topic.trim() || w.workDone.length)
    if (!filled.length && !generationId) return null
    return {
      schemaVersion: 'record-of-work-1.0',
      header,
      weeks,
    }
  }, [weeks, header, generationId])

  // A saved record for the class and term on the form, while this one is new.
  const classKey = [header.grade, header.subject, header.term, header.year].join('|')
  const savedForClass = useMemo(
    () => (generationId || savedRecords.some((r) => r.id === newDocId) ? null : findSavedRecord(savedRecords, header)),
    [savedRecords, header, generationId, newDocId],
  )
  const askWhichRecord = Boolean(savedForClass) && secondRecordFor !== classKey
  const classChosen = Boolean(header.grade && header.subject)

  // One document, one address: from its first save the record is open at
  // ?gen=…, so a refresh or a bookmark comes back to it, and the draft (which
  // only looks after work never saved) is finished with.
  const library = useLibraryDocSave({
    doc: artifact,
    docId: generationId,
    newDocId,
    canCreate: classChosen && !askWhichRecord,
    write: (existingId, doc, newId) => saveRecordOfWorkGeneration({ uid, existingId, newId, artifact: doc }),
    onSaved: (id, { created }) => {
      if (!created) return
      noteStudioItemMade('record_of_work')
      loadedIdRef.current = id
      setGenerationId(id)
      setSearchParams({ gen: id }, { replace: true })
      setSavedRecords((list) => [
        { id, tool: 'record_of_work', createdAt: Date.now(), output: artifact },
        ...list.filter((r) => r.id !== id),
      ])
    },
    // My Library holds every word now, so the draft of this record can go.
    onSettled: (id, { created, onScreen }) => {
      const done = created && onScreen ? draft.clear() : draft.clearMatching((p) => p.newDocId === id)
      done.catch(() => {})
    },
  })

  // Reset the studio to a fresh record — used when an id-load fails (so edits
  // and saves can never keep targeting a previously opened library item) and
  // when the teacher navigates from an opened record back to the plain route
  // (React Router reuses this component instance, so state must be cleared).
  const resetToFreshRecord = () => {
    library.flush()
    loadedIdRef.current = ''
    setHeader(freshHeader())
    setWeeks([blankRecordWeek(1)])
    showDocument(null)
    setHighlightWeek(null)
    library.adopt()
  }

  useEffect(() => {
    if (!openRecordId) {
      // Back on the plain route after viewing a record by id — start fresh so
      // the default flow never silently edits the previously opened record.
      if (loadedIdRef.current) { resetToFreshRecord(); setOpenState('idle') }
      return undefined
    }
    if (!uid || loadedIdRef.current === openRecordId) return undefined
    let cancelled = false
    setOpenState('loading')
    ;(async () => {
      const gen = await getGeneration(openRecordId).catch(() => null)
      if (cancelled) return
      // Ownership: admins can READ any generation, but this is a teacher
      // editing surface — only the owner may hydrate + save through it.
      const restored = gen && gen.ownerUid === uid ? restoreRecordFromGeneration(gen) : null
      if (!restored) {
        // Never leave a previously loaded record (or its generationId) behind a
        // failed load — the error card offers a genuinely fresh start.
        resetToFreshRecord()
        setOpenState('error')
        return
      }
      library.flush()
      loadedIdRef.current = openRecordId
      setHeader(restored.header)
      setWeeks(restored.weeks)
      showDocument(openRecordId)
      library.adopt()
      setOpenState('idle')
      if (Number.isInteger(openWeekParam) && openWeekParam >= 1) setHighlightWeek(openWeekParam)
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, openRecordId, openRetry])

  // Scroll to + temporarily highlight the deep-linked week; the highlight clears
  // once the teacher starts working (or after a few seconds). Never auto-edits.
  useEffect(() => {
    if (highlightWeek == null) return undefined
    const el = document.getElementById(`record-week-${highlightWeek}`)
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    const t = setTimeout(() => setHighlightWeek(null), 8000)
    return () => clearTimeout(t)
  }, [highlightWeek])

  // Saved schemes for the picker — quietly degrades to manual entry.
  useEffect(() => {
    if (!uid) return
    let cancelled = false
    listMyGenerations({ uid, tool: 'scheme_of_work' })
      .then((rows) => { if (!cancelled) { setSchemes(rows.filter((r) => r.output)); setSchemesStatus('ready') } })
      .catch(() => { if (!cancelled) setSchemesStatus('error') })
    return () => { cancelled = true }
  }, [uid])

  // Lesson plans and forecasts (for planned-topic pre-fill) and the records
  // already saved. Best-effort: the studio works with none of them.
  useEffect(() => {
    if (!uid) return
    let cancelled = false
    const load = (tool, set) => listMyGenerations({ uid, tool })
      .then((rows) => { if (!cancelled) set(rows || []) })
      .catch(() => { if (!cancelled) set([]) })
    load('lesson_plan', setPlans)
    load('weekly_forecast', setForecasts)
    load('record_of_work', setSavedRecords)
    return () => { cancelled = true }
  }, [uid])

  // Universal Draft Manager: cross-device auto-save + recovery (replaces the old
  // localStorage-only draft). Persists the working record; the library copy
  // (aiGenerations) is saved separately by useLibraryDocSave above. Off while a
  // saved record is open by id: there is ONE draft slot, and writing the opened
  // record into it would replace the teacher's own unsaved draft. The ref keeps
  // it off until the opened record has been cleared from state on the way back.
  const { featureFlags } = usePlatformSettings().settings
  const draft = useDraftManager({
    studioId: 'record_of_work',
    uid,
    draftId: 'record_of_work-current',
    descriptor: recordOfWorkDescriptor,
    state: { header, weeks, generationId, newDocId },
    enabled: Boolean(uid && !openRecordId && !loadedIdRef.current && featureFlags?.universalDrafts !== false),
    onRestore: (p) => {
      if (p.header) setHeader((h) => ({ ...h, ...p.header }))
      if (Array.isArray(p.weeks) && p.weeks.length) setWeeks(p.weeks)
      showDocument(p.generationId || null)
      if (p.newDocId) setNewDocId(p.newDocId)
      library.adopt({ saved: Boolean(p.generationId) })
    },
  })

  const setH = (field, value) => setHeader((h) => ({ ...h, [field]: value }))

  // Subjects come from the Syllabi Studio for the chosen grade (with the
  // curriculum-valid fall-back). The record stores the printed subject label,
  // so we map the slug options to label-valued ones and keep any custom value
  // already on the record (e.g. an older draft) selectable.
  const { subjectOptions: curriculumSubjectOptions } = useCurriculumOptions(header.grade)
  const subjectOptions = useMemo(() => {
    const opts = curriculumSubjectOptions.map((o) =>
      (o.group !== undefined ? o : { value: o.label, label: o.label }))
    if (header.subject && !opts.some((o) => o.value === header.subject)) {
      return [{ value: header.subject, label: header.subject }, ...opts]
    }
    return opts
  }, [curriculumSubjectOptions, header.subject])
  const subjectGroups = useMemo(() => {
    const groups = []
    let cur = null
    for (const o of subjectOptions) {
      if (o.group !== undefined) { if (cur) groups.push(cur); cur = { label: o.group, items: [] } }
      else { if (!cur) cur = { label: null, items: [] }; cur.items.push(o) }
    }
    if (cur) groups.push(cur)
    return groups
  }, [subjectOptions])

  const selectedScheme = useMemo(() => schemes.find((s) => s.id === schemeId) || null, [schemes, schemeId])
  const schemePicker = useMemo(() => buildSchemePickerOptions(schemes, {
    grade: header.grade,
    subject: header.subject,
    showAll: showAllSchemes,
    selectedId: schemeId,
    titleFor: titleForGeneration,
  }), [schemes, header.grade, header.subject, showAllSchemes, schemeId])

  // The School Calendar weeks for this record's term + year — week-ending
  // placeholders read from it.
  const headerTermWeeks = useMemo(
    () => getTermWeeks(Number(header.year), Number(header.term)),
    [header.year, header.term],
  )

  // The class a build is for may already have a record; ask before making another.
  const recordNoticeRef = useRef(null)
  function stopForSavedRecord(forHeader, { isNew = !generationId && !savedRecords.some((r) => r.id === newDocId) } = {}) {
    const found = isNew && findSavedRecord(savedRecords, forHeader)
    const key = [forHeader.grade, forHeader.subject, forHeader.term, forHeader.year].join('|')
    if (!found || secondRecordFor === key) return false
    setHeader((h) => ({ ...h, ...forHeader }))
    recordNoticeRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    toast.info('You already have a record of work for this class and term.')
    return true
  }
  function openSavedRecord(id) {
    draft.flush?.()
    setSearchParams({ gen: id })
  }

  function buildFromScheme({ replace = false } = {}) {
    if (!selectedScheme) { toast.error('Pick a saved scheme first.'); return }
    const built = buildRecordWeeks(selectedScheme.output)
    if (!built.length) { toast.error('That scheme has no weeks to log.'); return }
    const out = selectedScheme.output || {}
    const term = Number(out.header?.term || selectedScheme.inputs?.term || header.term) || header.term
    // The scheme's own academic year when it carries one, else this record's.
    const schemeYear = Number(selectedScheme.inputs?.year || out.header?.year)
    const year = Number.isInteger(schemeYear) && schemeYear > 2000 ? String(schemeYear) : header.year
    // Week-ending dates from the School Calendar for that term + year.
    const termWeeks = getTermWeeks(Number(year), Number(term))
    const forClass = {
      grade: selectedScheme.inputs?.grade || header.grade,
      subject: out.header?.subject || SUBJECT_LABEL[selectedScheme.inputs?.subject] || header.subject,
      term,
      year,
    }
    // A saved record for one class and term is never turned into another's: that
    // one stays in My Library and this becomes a new one. Nothing is replaced
    // then, so there is nothing to ask.
    const startsNew = library.hasCopy && isOtherRecordClass(header, forClass)
    if (!startsNew && !replace && weeks !== builtWeeksRef.current && weeks.some(recordWeekHasContent)) {
      setConfirmReplace(true)
      return
    }
    if (startsNew) {
      library.flush()
      loadedIdRef.current = ''
      showDocument(null)
      setHighlightWeek(null)
      if (openRecordId) setSearchParams({}, { replace: true })
    }
    if (stopForSavedRecord(forClass, startsNew ? { isNew: true } : undefined)) {
      if (startsNew) {
        setWeeks([blankRecordWeek(1)])
        library.adopt()
      }
      return
    }
    const nextWeeks = fillWeekEndingsFromCalendar(built, termWeeks)
    builtWeeksRef.current = nextWeeks
    setWeeks(nextWeeks)
    setHeader((h) => ({ ...h, ...forClass }))
    if (startsNew) {
      library.adopt({ saved: false })
      toast.success(`${built.length} weeks loaded as a new record. The one you had open is in My Library.`)
      return
    }
    toast.success(`${built.length} weeks loaded${termWeeks.length ? ' with week-ending dates from the School Calendar' : ''} — log coverage and remarks as you teach.`)
  }

  // Build the term from the School Calendar (real week-ending dates) with each
  // week's planned topic pre-filled from the teacher's lesson plans.
  function buildFromCalendar() {
    if (!classChosen) {
      toast.error('Choose the grade and subject under Record details first.')
      return
    }
    if (stopForSavedRecord({ grade: header.grade, subject: header.subject, term: header.term, year: header.year })) return
    const termWeeks = getTermWeeks(Number(header.year), Number(header.term))
    if (!termWeeks.length) {
      toast.error('School-week information is unavailable for that term and year. Review your School Calendar settings, then try again.')
      return
    }
    // Merge-not-overwrite: weeks already carrying typed work keep every teacher
    // value; only blank topic/subtopic/week-ending cells are filled in.
    const { weeks: built, plannedCount, preservedCount, conflictWeeks } = buildRecordOfWorkFromPlan({
      generations: plans,
      forecasts,
      termWeeks,
      existingWeeks: weeks,
      grade: header.grade,
      subject: header.subject,
      termNumber: Number(header.term),
      academicYear: header.year,
    })
    setWeeks(built)
    const bits = [`${built.length} weeks from the calendar`]
    if (plannedCount > 0) bits.push(`${plannedCount} planned topic${plannedCount === 1 ? '' : 's'} filled from your lesson plans and forecasts`)
    if (preservedCount > 0) bits.push(`${preservedCount} week${preservedCount === 1 ? '' : 's'} you already filled kept as-is`)
    toast.success(`${bits.join(' · ')}. Log the work actually covered as you teach.`)
    if (conflictWeeks.length) {
      toast.info(`Week${conflictWeeks.length === 1 ? '' : 's'} ${conflictWeeks.join(', ')} had more than one planned topic. The others are under Work done.`)
    }
  }

  function updateWeek(index, field, value) {
    setHighlightWeek(null) // teacher started working — drop the deep-link highlight
    setWeeks((list) => list.map((w, i) => (i !== index ? w : field === 'workDone' ? withWorkDone(w, value) : { ...w, [field]: value })))
  }

  // Variance detail (digital-only; never printed/exported). The variance key is
  // present on a row only while it holds content, so untouched weeks keep the
  // exact legacy shape.
  function updateVarianceField(index, field, value) {
    setHighlightWeek(null)
    setWeeks((list) => list.map((w, i) => (i === index ? weekWithVarianceField(w, field, value) : w)))
  }

  function addWeek() {
    setWeeks((list) => {
      const last = Number(list[list.length - 1]?.week)
      const next = Number.isFinite(last) ? last + 1 : list.length + 1
      return [...list, blankRecordWeek(next)]
    })
  }

  function removeWeek(index) {
    setWeeks((list) => (list.length > 1 ? list.filter((_, i) => i !== index) : list))
  }

  // Planned-vs-actual comparison (derived at render, never stored). Only the
  // live calendar week for THIS record's term/year produces due/overdue states;
  // an unresolvable calendar means no date-derived state at all — recorded
  // coverage always wins either way.
  const currentWeek = useMemo(
    () => currentWeekForRecord(header, getCurrentForecastWeek()),
    [header],
  )
  const attentionSummary = useMemo(
    () => recordAttentionSummary(weeks, currentWeek),
    [weeks, currentWeek],
  )

  const summary = useMemo(() => coverageSummary(weeks), [weeks])

  const { records: offeredRecords, thisTerm: offeredAreThisTerm } = useMemo(
    () => recordsToOffer(savedRecords, header),
    [savedRecords, header],
  )

  // The name the saved copy carries in the library (same title the library
  // shows), with a plain fallback while the header is still blank.
  const savedTitle = useMemo(() => {
    const t = titleForGeneration({ tool: 'record_of_work', output: { header } })
    return /record of work/i.test(t) && (header.subject || header.grade) ? t : 'Record of Work'
  }, [header])

  function clearAll() {
    library.flush()
    // The teacher is most likely starting again for the same class.
    setHeader((h) => {
      const fresh = freshHeader()
      return { ...fresh, grade: h.grade || fresh.grade, subject: h.subject || fresh.subject }
    })
    setWeeks([blankRecordWeek(1)])
    setSchemeId('')
    setShowAllSchemes(false)
    showDocument(null)
    library.adopt()
    setConfirmClear(false)
    if (openRecordId) {
      // The draft slot belongs to work never saved, not to an opened record.
      loadedIdRef.current = ''
      setSearchParams({}, { replace: true })
    } else {
      draft.clear().catch(() => {})
    }
    toast.info('Cleared. Starting a fresh record of work.')
  }

  async function onSaveToLibrary() {
    if (!artifact) return
    if (!generationId && !classChosen) {
      toast.error('Choose the grade and subject under Record details first.')
      return
    }
    if (askWhichRecord) {
      stopForSavedRecord({ grade: header.grade, subject: header.subject, term: header.term, year: header.year })
      return
    }
    try {
      const first = !generationId
      await library.save()
      toast.success(first ? 'Saved in My Library.' : 'Your changes are saved.')
    } catch (err) {
      console.error('[RecordOfWorkStudio] save failed', err)
      toast.error(err?.message || 'Could not save to My Library. Please try again.')
    }
  }

  async function onExportDocx() {
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'record_of_work' })) return
    if (!artifact) return
    const name = buildDownloadName({ docType: 'Record of Work', grade: header.grade, subject: header.subject, term: header.term })
    try {
      // Loaded on the click, not with the page: the Word runtime (docx-vendor,
      // ~240 kB and not in the offline precache) used to be downloaded before
      // the studio could paint at all.
      const { downloadRecordOfWorkDocx } = await import('../../../engines/export-engine/recordOfWorkToDocx')
      await downloadRecordOfWorkDocx(artifact, name, { attribution: isFreePlanTeacher({ userProfile, isAdmin }) })
      toast.success('Record of work downloaded.')
    } catch (err) {
      console.error('[RecordOfWorkStudio] docx export failed', err)
      toast.error('Could not build the Word file. Please try again.')
    }
  }

  return (
    <div className="studio-page">
      <SeoHelmet title="Record of work" noIndex />
      <div className="w-full">
        <StudioPageHeader
          eyebrow="Record of Work"
          title="What you actually taught, week by week"
          subtitle="Pull the term straight out of your scheme of work, then log coverage and remarks as you teach — ready for the head teacher's check."
          icon={ChartNoAxesColumnIncreasing}
        />

        <div className="space-y-6">
          {/* Opening an existing record by id — loading + safe not-found states. */}
          {openState === 'loading' && (
            <div className="rounded-xl border theme-border theme-card px-4 py-3 text-sm" role="status" style={{ color: 'var(--zt-text-muted)' }}>
              Opening your Record of Work…
            </div>
          )}
          {openState === 'error' && (
            <div className="rounded-xl border-2 px-4 py-3 space-y-2" role="alert" style={{ borderColor: 'var(--danger)', background: 'var(--danger-bg)', color: 'var(--danger-fg)' }}>
              <p className="font-bold">Record of Work not found</p>
              <p className="text-sm">It may have been deleted or moved, or you may not have permission to open it. You can start a fresh record below.</p>
              <div className="flex flex-wrap gap-2">
                <Link to="/teacher/library?type=records_of_work" className="studio-btn-ghost">Open My Library</Link>
                <Link to="/teacher" className="studio-btn-ghost">Return to Dashboard</Link>
                <button type="button" className="studio-btn-ghost" onClick={() => { loadedIdRef.current = ''; setOpenRetry((n) => n + 1) }}>
                  Try again
                </button>
              </div>
            </div>
          )}
          {/* The shared current-draft recovery is suppressed when a specific
              record was opened by id: restoring an unrelated draft here would
              overwrite the opened record's state (and its save target). The
              stored draft is kept — it reappears on a normal visit. */}
          {!openRecordId && <DraftRecoveryPrompt {...draft} label="record of work" />}
          {/* ── Records already saved ── */}
          {!generationId && openState === 'idle' && (askWhichRecord ? (
            <section
              ref={recordNoticeRef}
              className="rounded-xl border-2 px-4 py-3 space-y-2"
              role="status"
              style={{ borderColor: 'var(--warning)', background: 'var(--warning-bg)', color: 'var(--warning-fg)' }}
            >
              <p className="font-bold">You already have a record of work for this class and term</p>
              <p className="text-sm">
                {titleForGeneration(savedForClass)}. Open it to carry on where you stopped.
                {artifact && ' What you have typed here is kept as a draft.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="studio-btn-primary" onClick={() => openSavedRecord(savedForClass.id)}>Open it</button>
                <button type="button" className="studio-btn-ghost" onClick={() => setSecondRecordFor(classKey)}>Make a new one</button>
              </div>
            </section>
          ) : !artifact && offeredRecords.length > 0 && (
            <section className="studio-card p-5 space-y-3">
              <h2 className="studio-display" style={{ fontSize: 20, margin: 0 }}>
                {offeredAreThisTerm ? `Your records for Term ${header.term} ${header.year}` : 'Your latest records of work'}
              </h2>
              <ul className="space-y-2">
                {offeredRecords.map((rec) => (
                  <li key={rec.id}>
                    <button
                      type="button"
                      className="studio-btn-ghost w-full text-left justify-between"
                      onClick={() => openSavedRecord(rec.id)}
                    >
                      <span>{titleForGeneration(rec)}</span>
                      <span className="font-bold">Open</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {/* ── Build from a scheme ── */}
          <section className="studio-card p-5 space-y-3">
            <div>
              <h2 className="studio-display" style={{ fontSize: 20, margin: 0 }}>Start from your scheme of work</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--zt-text-muted)' }}>
                {schemesStatus === 'ready' && schemes.length === 0
                  ? 'No saved schemes yet. Make one first, or type the weeks below.'
                  : "Every scheme week arrives prefilled with its planned work; mark each week as you teach it, and only taught weeks print as work done."}
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-[3fr_auto] gap-3 items-end">
              <div>
                <label className="studio-label" htmlFor="record-saved-scheme">Saved scheme</label>
                <select id="record-saved-scheme" value={schemeId} onChange={(e) => setSchemeId(e.target.value)} className="studio-input" disabled={schemesStatus !== 'ready' || !schemes.length}>
                  <option value="">{schemesStatus === 'loading' ? 'Loading your schemes…' : schemesStatus === 'error' ? 'Could not load schemes' : schemes.length ? 'Choose a scheme…' : 'No saved schemes'}</option>
                  {schemePicker.options.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
                {schemesStatus === 'ready' && (schemePicker.filtering || showAllSchemes || schemePicker.noMatches) && (
                  <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
                    {schemePicker.noMatches
                      ? 'No saved scheme matches this grade and subject — showing all your schemes.'
                      : showAllSchemes
                        ? 'Showing all your schemes. '
                        : `Showing ${schemePicker.matchCount} of ${schemePicker.totalCount} schemes for this class. `}
                    {!schemePicker.noMatches && (
                      <button type="button" className="font-bold underline" onClick={() => setShowAllSchemes((v) => !v)}>
                        {showAllSchemes ? 'Show only this class' : 'Show all'}
                      </button>
                    )}
                  </p>
                )}
              </div>
              <button type="button" onClick={() => buildFromScheme()} disabled={!schemeId} className="studio-btn-primary disabled:opacity-50">
                ▶ Build the term
              </button>
            </div>
            {/* Calendar + lesson-plan build — an alternative to a saved scheme:
                real week-ending dates from the School Calendar, planned topics
                pulled from this term's lesson plans. Uses the grade/subject/term
                set in Record details below. */}
            <div className="mt-3 pt-3 border-t theme-border flex flex-wrap items-center gap-3">
              <button type="button" onClick={buildFromCalendar} className="studio-btn-ghost">
                📅 Fill from the School Calendar and my plans
              </button>
              <span className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
                Uses your lesson plans and weekly forecasts for Term {header.term} {header.year}, and the grade and subject below.
              </span>
            </div>
          </section>

          {/* ── Record details ── */}
          <section className="studio-card p-5 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="studio-label" htmlFor="record-school">School</label>
                <input id="record-school" type="text" value={header.school} maxLength={120} onChange={(e) => setH('school', e.target.value)} placeholder="School name" className="studio-input" />
              </div>
              <div>
                <label className="studio-label" htmlFor="record-teachers-name">Teacher's name</label>
                <input id="record-teachers-name" type="text" value={header.teacherName} maxLength={80} onChange={(e) => setH('teacherName', e.target.value)} placeholder="Mr / Mrs …" className="studio-input" />
              </div>
              <div>
                <label className="studio-label" htmlFor="record-grade">Grade</label>
                <select id="record-grade" value={header.grade} onChange={(e) => setH('grade', e.target.value)} className="studio-input">
                  <option value="">Choose a grade…</option>
                  {TEACHER_GRADES.filter((g) => g.value).map((g) => (
                    <option key={g.value} value={g.value}>{g.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="studio-label" htmlFor="record-subject">Subject</label>
                <select id="record-subject" value={header.subject} onChange={(e) => setH('subject', e.target.value)} className="studio-input">
                  <option value="">Choose a subject…</option>
                  {subjectGroups.map((g, i) => (g.label
                    ? <optgroup key={i} label={g.label}>{g.items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
                    : g.items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
                  ))}
                </select>
              </div>
              <div>
                <label className="studio-label" htmlFor="record-term">Term</label>
                <select id="record-term" value={String(header.term)} onChange={(e) => setH('term', Number(e.target.value))} className="studio-input">
                  {[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label" htmlFor="record-year">Year</label>
                <input id="record-year" type="text" value={header.year} maxLength={8} onChange={(e) => setH('year', e.target.value)} className="studio-input" />
              </div>
            </div>
          </section>

          {/* ── Week logs ── */}
          <section className="studio-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="studio-display" style={{ fontSize: 20, margin: 0 }}>The term, week by week</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--zt-text-muted)' }}>
                  One line per item of work done. Mark coverage after each week — remarks are for what to re-teach or carry over.
                </p>
                {attentionSummary && (
                  <p className="text-xs mt-1 font-bold" style={{ color: 'var(--warning-fg)' }} role="status">
                    ⏰ {attentionSummary}
                  </p>
                )}
              </div>
              <button type="button" onClick={addWeek} className="studio-btn-ghost">＋ Add week</button>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {weeks.map((w, i) => {
                const status = weekComparisonStatus(w, currentWeek)
                const meta = WEEK_STATUS_META[status]
                const highlighted = highlightWeek != null && Number(w.week) === highlightWeek
                return (
                <div
                  key={i}
                  id={`record-week-${w.week}`}
                  className="rounded-xl border theme-border theme-card p-3 space-y-2"
                  style={highlighted ? { boxShadow: '0 0 0 3px #fcd34d', borderColor: '#f59e0b' } : undefined}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-black uppercase tracking-wide" style={{ color: 'var(--zt-text)' }}>Week {w.week || i + 1}</p>
                      {/* Text + icon, never colour alone. Derived, not stored. */}
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded-full border"
                        style={STATUS_TONE[meta.tone] || STATUS_TONE.plain}
                      >
                        {meta.icon} {meta.label}
                      </span>
                    </div>
                    {weeks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeWeek(i)}
                        className="text-xs font-bold px-2 py-1 rounded-lg text-rose-700 hover:bg-rose-50"
                        aria-label={`Remove week ${w.week || i + 1}`}
                      >
                        ✕ Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="studio-label" htmlFor={`record-${i}-week-number`}>Week number</label>
                      <input id={`record-${i}-week-number`} type="text" value={w.week} maxLength={4} onChange={(e) => updateWeek(i, 'week', e.target.value)} className="studio-input !py-1.5 text-sm" />
                    </div>
                    <div>
                      <label className="studio-label" htmlFor={`record-${i}-week-ending`}>Week ending</label>
                      <input id={`record-${i}-week-ending`} type="text" value={w.weekEnding} maxLength={20} onChange={(e) => updateWeek(i, 'weekEnding', e.target.value)} placeholder={weekEndingPlaceholder(headerTermWeeks, w.week)} className="studio-input !py-1.5 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="studio-label" htmlFor={`record-${i}-topic`}>Topic</label>
                    <input id={`record-${i}-topic`} type="text" value={w.topic} maxLength={120} onChange={(e) => updateWeek(i, 'topic', e.target.value)} className="studio-input !py-1.5 text-sm" />
                    {w.sourceLessonPlanId && (
                      <Link
                        to={`/teacher/library/${w.sourceLessonPlanId}`}
                        className="text-[11px] font-bold underline"
                        style={{ color: 'var(--info-fg)' }}
                        title="Open the lesson plan this planned topic came from"
                      >
                        📘 From your lesson plan
                      </Link>
                    )}
                  </div>
                  <div>
                    <label className="studio-label" htmlFor={`record-${i}-sub-topic`}>Sub-topic</label>
                    <input id={`record-${i}-sub-topic`} type="text" value={w.subtopic} maxLength={160} onChange={(e) => updateWeek(i, 'subtopic', e.target.value)} className="studio-input !py-1.5 text-sm" />
                  </div>
                  <div>
                    <label className="studio-label" htmlFor={`record-${i}-work-done`}>Work done (one per line)</label>
                    <ListTextarea id={`record-${i}-work-done`} rows={4} value={w.workDone} onChange={(list) => updateWeek(i, 'workDone', list)} className="studio-input !py-1.5 text-sm resize-none" />
                    {w.workDone.length > 0 && printedWorkDone(w).length === 0 && (
                      <p className="text-xs mt-1" style={{ color: 'var(--zt-text-muted)' }}>
                        {w.coverage === 'none'
                          ? 'This was the plan. It does not print, because the week was not covered.'
                          : 'This is the plan. It prints when you mark the week as covered.'}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="studio-label" htmlFor={`record-${i}-coverage`}>Coverage</label>
                      <select id={`record-${i}-coverage`} value={w.coverage} onChange={(e) => updateWeek(i, 'coverage', e.target.value)} className="studio-input !py-1.5 text-sm">
                        {COVERAGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="studio-label" htmlFor={`record-${i}-remarks`}>Remarks (optional)</label>
                      <input id={`record-${i}-remarks`} type="text" value={w.remarks} maxLength={200} onChange={(e) => updateWeek(i, 'remarks', e.target.value)} placeholder="e.g. re-teach carrying tens" className="studio-input !py-1.5 text-sm" />
                    </div>
                  </div>
                  {/* Variance detail. Per the 2026-07-15 statutory sign-off,
                      ONLY the follow-up action prints (inside REMARKS); date
                      taught, reason and initials stay digital-only. Optional;
                      legacy records need no backfill. */}
                  <details open={weekHasVariance(w)}>
                    <summary className="text-xs font-bold cursor-pointer" style={{ color: 'var(--zt-text-muted)' }}>
                      Variance details (optional — only the follow-up prints, in REMARKS)
                    </summary>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <div>
                        <label className="studio-label" htmlFor={`record-${i}-date-actually-taught`}>Date actually taught</label>
                        <input id={`record-${i}-date-actually-taught`} type="date" value={w.variance?.actualDate || ''} onChange={(e) => updateVarianceField(i, 'actualDate', e.target.value)} className="studio-input !py-1.5 text-sm" />
                      </div>
                      <div>
                        <label className="studio-label" htmlFor={`record-${i}-teacher-initials`}>Teacher initials</label>
                        <input id={`record-${i}-teacher-initials`} type="text" value={w.variance?.initials || ''} maxLength={10} onChange={(e) => updateVarianceField(i, 'initials', e.target.value)} placeholder="e.g. MM" className="studio-input !py-1.5 text-sm" />
                      </div>
                      <div>
                        <label className="studio-label" htmlFor={`record-${i}-reason-for-variance`}>Reason for variance</label>
                        <input id={`record-${i}-reason-for-variance`} type="text" value={w.variance?.reason || ''} maxLength={300} onChange={(e) => updateVarianceField(i, 'reason', e.target.value)} placeholder="e.g. school event" className="studio-input !py-1.5 text-sm" />
                      </div>
                      <div>
                        <label className="studio-label" htmlFor={`record-${i}-follow-up-action`}>Follow-up action (prints in REMARKS)</label>
                        <input id={`record-${i}-follow-up-action`} type="text" value={w.variance?.followUp || ''} maxLength={300} onChange={(e) => updateVarianceField(i, 'followUp', e.target.value)} placeholder="e.g. complete next lesson" className="studio-input !py-1.5 text-sm" />
                      </div>
                    </div>
                  </details>
                </div>
                )
              })}
            </div>
          </section>

          {/* ── Document preview ── */}
          <section className="studio-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="studio-display" style={{ fontSize: 20, margin: 0 }}>Your record of work</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--zt-text-muted)' }}>
                  Exactly what prints — with the signature block the head teacher checks.
                  {artifact && ` Coverage so far: ${summary.full} full · ${summary.partial} partial · ${summary.none} not covered · ${summary.blank} not logged.`}
                </p>
              </div>
              <div className="flex gap-2 flex-wrap items-center">
                {generationId
                  ? <LibrarySaveStatus state={library.state} />
                  : <DraftStatusIndicator status={draft.status} savedAt={draft.savedAt} online={draft.online} />}
                <button type="button" onClick={() => setConfirmClear(true)} className="studio-btn-ghost text-rose-700">Clear all</button>
                <button
                  type="button"
                  onClick={onSaveToLibrary}
                  disabled={!artifact || library.state === 'saving' || library.state === 'waiting' || (generationId && !library.dirty)}
                  className="studio-btn-ghost disabled:opacity-50"
                >
                  {library.state === 'saving' ? 'Saving…' : generationId ? (library.dirty ? '💾 Save changes' : '✓ Saved') : '💾 Save to My Library'}
                </button>
                <button type="button" onClick={onExportDocx} disabled={!artifact} className="studio-btn-primary disabled:opacity-50">
                  📄 Download .docx (landscape)
                </button>
              </div>
            </div>
            {generationId && (
              <p className="text-xs mb-3 -mt-2" style={{ color: 'var(--zt-text-muted)' }}>
                In your library as <strong>{savedTitle}</strong> — <Link to={`/teacher/library/${generationId}`} className="font-bold underline">open the saved copy</Link>.
              </p>
            )}
            {artifact && !generationId && !classChosen && (
              <p className="text-xs mb-3 -mt-2 font-bold" role="status" style={{ color: 'var(--warning-fg)' }}>
                Choose the grade and subject under Record details, and this record is saved in My Library.
              </p>
            )}
            {artifact ? (
              <RecordOfWorkView record={artifact} />
            ) : (
              <div className="rounded-xl border border-dashed theme-border bg-white/60 py-14 text-center text-sm" style={{ color: 'var(--zt-text-muted)' }}>
                Build the term from your scheme above, or type a week's topic — the record appears here as you go.
              </div>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear the whole record?"
        message="Every week's log is removed and the saved draft is deleted (a copy already saved to your library stays there). This cannot be undone."
        confirmLabel="Clear everything"
        variant="danger"
        onConfirm={clearAll}
        onCancel={() => setConfirmClear(false)}
      />
      <ConfirmDialog
        open={confirmReplace}
        title="Replace the weeks you have now?"
        message="Building from the scheme replaces every week in this record, including the coverage and remarks you typed. This cannot be undone. To keep them, press Cancel."
        confirmLabel="Replace the weeks"
        variant="danger"
        onConfirm={() => { setConfirmReplace(false); buildFromScheme({ replace: true }) }}
        onCancel={() => setConfirmReplace(false)}
      />
    </div>
  )
}
