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

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { SBA_CURRICULUM_CBC, sbaComboDraftId } from '../../../config/sbaCurriculum'
import { useSbaCurriculum, withSbaCurriculum } from '../../../hooks/useSbaCurriculum'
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
import StudioPageHeader from '../../../shared/components/StudioPageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import SbaWorkflowNote from '../components/SbaWorkflowNote'
import SbaCurriculumSwitch from '../components/SbaCurriculumSwitch'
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
  const { currentUser, userProfile, isAdmin } = useAuth()
  const toast = useToast()
  const uid = currentUser?.uid

  const { curriculum, setCurriculum, autoOld, config } = useSbaCurriculum()
  const isCbc = curriculum === SBA_CURRICULUM_CBC
  // Deep-link support: the Recovery Centre resumes a per-combo draft with
  // ?subject=&grade= (and ?curriculum=). Seed from the URL when the values are
  // valid for the active curriculum, else default.
  const [searchParams] = useSearchParams()
  const [subject, setSubject] = useState(() => {
    const s = searchParams.get('subject')
    return s && config.getSubject(s) ? s : 'mathematics'
  })
  const [grade, setGrade] = useState(() => {
    const g = searchParams.get('grade')
    return g && config.grades.some((x) => x.value === g) ? g : config.defaultGrade
  })
  const [header, setHeader] = useState(() => ({
    school: userProfile?.school || userProfile?.schoolName || '',
    className: '',
    year: String(new Date().getFullYear()),
  }))
  const [statuses, setStatuses] = useState({})

  // Library persistence — one saved doc per subject + grade plan.
  const [generationId, setGenerationId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [dirtySinceSave, setDirtySinceSave] = useState(false)

  // Switching curriculum swaps the grade list — reset to that curriculum's first.
  const lastCurriculumRef = useRef(curriculum)
  useEffect(() => {
    if (lastCurriculumRef.current === curriculum) return
    lastCurriculumRef.current = curriculum
    setGrade(config.defaultGrade)
    setSubject((cur) => (config.getSubject(cur) ? cur : 'mathematics'))
  }, [curriculum, config])

  const subjectMeta = config.getSubject(subject)
  const plan = useMemo(
    () => buildSbaPlan(subject, grade, statuses, curriculum),
    [subject, grade, statuses, curriculum],
  )

  // Universal Draft Manager: one cross-device draft per (curriculum, subject,
  // grade) combo. The composite draftId re-keys on switch; that combo's saved
  // plan is auto-accepted below to keep today's silent per-combo load.
  // Old-curriculum ids are unchanged so existing plans survive. The library
  // copy (aiGenerations) is saved separately by useLibraryAutoSave.
  const { featureFlags } = usePlatformSettings().settings
  const draft = useDraftManager({
    studioId: 'sba_planner',
    uid,
    draftId: sbaComboDraftId('sba_planner', curriculum, subject, grade),
    descriptor: sbaPlannerDescriptor,
    state: { header, statuses, generationId },
    enabled: Boolean(uid && featureFlags?.universalDrafts !== false),
    onRestore: (p) => {
      // Direct setters (no markDirty), so a restored plan reads "✓ Saved".
      setStatuses(p.statuses && typeof p.statuses === 'object' ? p.statuses : {})
      if (p.header) setHeader((h) => ({ ...h, ...p.header }))
      setGenerationId(p.generationId ?? null)
    },
  })

  // Silent per-combo load (no prompt), matching today's behaviour — cross-device.
  const acceptRecoveryRef = useRef(draft.acceptRecovery)
  acceptRecoveryRef.current = draft.acceptRecovery
  const recoveryAvailable = draft.recovery.available
  useEffect(() => {
    if (recoveryAvailable) acceptRecoveryRef.current()
  }, [recoveryAvailable])

  // Switching to a combo with NO saved draft clears the previous combo's
  // statuses (the manager does nothing for an empty combo). Skips the first
  // mount; header is kept (matches the old behaviour).
  const comboKeyRef = useRef(`${curriculum}:${subject}:${grade}`)
  useEffect(() => {
    const key = `${curriculum}:${subject}:${grade}`
    if (comboKeyRef.current === key) return
    comboKeyRef.current = key
    setStatuses({})
    setGenerationId(null)
    setDirtySinceSave(false)
  }, [curriculum, subject, grade])

  // Mark the saved library copy stale on a genuine *user* edit. (Driven from
  // the mutators below rather than a [header, statuses] effect: that effect
  // also fired on mount and on every draft-restore / profile back-fill, so a
  // freshly-loaded plan always read "Update in library" instead of "Saved".)
  const markDirty = () => setDirtySinceSave(true)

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

  const setH = (field, value) => { markDirty(); setHeader((h) => ({ ...h, [field]: value })) }

  function advance(colKey) {
    markDirty()
    setStatuses((s) => ({ ...s, [colKey]: nextSbaStatus(s[colKey]) }))
  }
  function setStatus(colKey, value) {
    markDirty()
    setStatuses((s) => ({ ...s, [colKey]: value }))
  }
  function markAll(value) {
    if (!plan) return
    markDirty()
    const next = {}
    for (const g of plan.groups) for (const c of g.columns) next[c.key] = value
    setStatuses(next)
  }

  // Switching re-keys the draft manager, which would drop an edit still inside
  // its debounce window; write the outgoing snapshot (and any unsaved library
  // edit) before the plan is swapped out.
  function beforeSwitch() {
    Promise.resolve(draft.flush?.()).catch(() => {})
    if (dirtySinceSave && generationId) onSaveToLibrary({ silent: true, leaving: true })
  }
  function switchCurriculum(next) {
    if (next === curriculum) return
    beforeSwitch()
    setCurriculum(next)
  }
  function switchSubject(next) {
    beforeSwitch()
    setSubject(next)
  }
  function switchGrade(next) {
    beforeSwitch()
    setGrade(next)
  }

  async function onSaveToLibrary({ silent = false, leaving = false } = {}) {
    // Leaving the sheet is its last chance to be saved, so it does not wait for
    // a save already on its way (which, offline, may not finish for a long time).
    if (!plan || (saving && !leaving)) return
    const startedFor = `${curriculum}:${subject}:${grade}`
    setSaving(true)
    try {
      const id = await saveSbaPlanGeneration({ uid, existingId: generationId, artifact })
      // Saved, but if the teacher has moved to the other curriculum meanwhile
      // this id belongs to the OLD plan — don't adopt it (see SbaMarkTracker).
      if (comboKeyRef.current !== startedFor) return
      setGenerationId(id)
      setDirtySinceSave(false)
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
          emoji="🗂️"
        />

        <SbaCurriculumSwitch curriculum={curriculum} onChange={switchCurriculum} autoOld={autoOld} disabled={saving} />

        <SbaWorkflowNote current="planner" curriculum={curriculum} />

        <div className="flex flex-wrap gap-2 mb-4 text-xs">
          <Link to={withSbaCurriculum('/teacher/generate/sba', curriculum)} className="studio-btn-ghost">🏫 Create SBA tasks →</Link>
          <Link to={withSbaCurriculum('/teacher/generate/sba-tracker', curriculum)} className="studio-btn-ghost">🧮 Open the Mark Tracker →</Link>
        </div>

        <div className="space-y-6">
          {/* ── Selectors ── */}
          <section className="studio-card p-5 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="studio-label">Subject</label>
                <select value={subject} onChange={(e) => switchSubject(e.target.value)} aria-label="Subject" className="studio-input">
                  {config.subjects.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label">Grade</label>
                <select value={grade} onChange={(e) => switchGrade(e.target.value)} aria-label="Grade" className="studio-input">
                  {config.grades.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                </select>
              </div>
              <div>
                <label className="studio-label">School</label>
                <input type="text" value={header.school} maxLength={120} disabled={draft.loading}
                  onChange={(e) => setH('school', e.target.value)} placeholder="School name" className="studio-input" />
              </div>
              <div>
                <label className="studio-label">Class</label>
                <input type="text" value={header.className} maxLength={40} disabled={draft.loading}
                  onChange={(e) => setH('className', e.target.value)} placeholder="e.g. 5 Blue" className="studio-input" />
              </div>
              <div>
                <label className="studio-label">Year</label>
                <input type="text" value={header.year} maxLength={4} disabled={draft.loading}
                  onChange={(e) => setH('year', e.target.value.replace(/[^\d]/g, ''))} className="studio-input" />
              </div>
            </div>
          </section>

          {/* ── Overall progress ── */}
          {/* Locked, like the tasks below, until the saved plan has been looked
              for: it replaces these statuses, so none may be set before then. */}
          {plan && (
            <fieldset disabled={draft.loading} aria-busy={draft.loading} className="studio-card p-5 min-w-0">
              {draft.loading && (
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
                  <button type="button" onClick={() => markAll('not_started')} className="studio-btn-ghost text-xs">Reset all</button>
                  <button type="button" onClick={() => markAll('marked')} className="studio-btn-ghost text-xs">Mark all done</button>
                  <button
                    type="button"
                    onClick={onSaveToLibrary}
                    disabled={saving || (generationId && !dirtySinceSave)}
                    className="studio-btn-ghost text-xs disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : generationId ? (dirtySinceSave ? '💾 Update in library' : '✓ Saved') : '💾 Save to library'}
                  </button>
                  <button type="button" onClick={onExport} className="studio-btn-primary text-xs">📄 Download plan (.docx)</button>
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
                  <span key={s.value} className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${TONE_CLASSES[s.tone]}`}>
                    {s.label}
                  </span>
                ))}
                <span className="text-[11px] theme-text-secondary self-center">— tap a task to advance its status</span>
              </div>
            </fieldset>
          )}

          {/* ── Groups ── */}
          {plan && plan.groups.map((g) => (
            <fieldset key={g.group} disabled={draft.loading} className="studio-card p-5 min-w-0">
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
                        <span className="text-[11px] opacity-80">/{c.max} · {meta.label}</span>
                      </button>
                      <select
                        value={st}
                        onChange={(e) => setStatus(c.key, e.target.value)}
                        aria-label={`${c.label} status`}
                        className="text-[11px] font-bold rounded-lg border border-white/60 bg-white/70 px-1.5 py-1"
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
    </div>
  )
}
