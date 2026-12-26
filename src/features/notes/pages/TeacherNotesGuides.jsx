/**
 * TeacherNotesGuides — /teacher/notes-guides ("Notes & Guides" in the
 * teacher sidebar).
 *
 * Teachers pick a topic and see two tabs:
 *   • Learner Notes — the published learner note, exactly as learners get
 *     it (BlocksPreview renders through the learner reader's ReaderBlock);
 *   • Teacher's Guide — the guide written for that note (guides/), or a
 *     plain "guide coming" line where none is written yet.
 *
 * Both tabs follow the Page picker (Plain / Lines / Squares), which starts
 * on Lines like the learner reader.
 *
 * The note's practice quiz is NOT offered as the learner's timed quiz here.
 * Teachers get TeacherQuizTools instead: the quiz and a separate answer key
 * as printable PDFs, plus an untimed "try it as a learner" preview.
 *
 * Teachers cannot open the learner reader at /notes (LearnerOnlyRoute), so
 * this page is how they read the notes their learners use. It reads the
 * same published notes the learner hub lists — reader-format notes for the
 * learner grades — and writes nothing.
 *
 * Guides written for notes that are not in the reader format yet (HELD_GUIDES)
 * are listed too, as teacher-only topics built from the bundle's first
 * version of the note (guides/data/heldNotes.json, loaded only for a grade
 * that has one). Learners cannot open those notes, and both tabs say so.
 *
 * The address holds what was picked (guides/pageStateCore.js): opening a topic
 * adds one step to the browser's history, changing a filter replaces it, so
 * Back, refresh and a shared link all work. With nothing in the address the
 * page opens on the last place used on this device, else on the teacher's
 * first class that has notes. The guides themselves load one file at a time,
 * when a topic is opened (guides/guideIndex.js).
 *
 * Lives in the notes feature rather than its own because the Learner Notes
 * tab IS the notes feature's reader; a separate feature would have to reach
 * into this one's internals for it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { LEARNER_GRADES, TEACHER_ONLY_NOTE_GRADES, isTeacherOnlyNoteGrade } from '../../../config/curriculum'
import { useAuth } from '../../../contexts/AuthContext'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'
import { printLabel, printSavesPdf } from '../../../utils/printDocument'
import { useTeachingProfile } from '../../teacherSettings'
import { fetchLearnerNotes } from '../lib/firestore'
import { isReaderNote } from '../reader/readerCore'
import BlocksPreview from '../reader/BlocksPreview'
import { READING_PAGES } from '../reader/readingPrefsCore'
import { useReadingPrefs } from '../reader/useReadingPrefs'
import TeacherGuideView from '../guides/TeacherGuideView'
import TeacherQuizTools from '../guides/TeacherQuizTools'
import { endQuizOf } from '../lib/readingResume'
import { groupNotesBySubject, withHeldTopics } from '../guides/guideCore'
import { gradeHasHeldGuides, guideKeyForTopic } from '../guides/guideIndex'
import { printGuide } from '../guides/guidePrint'
import {
  gradeFromProfile, ownSubjectsFirst, readAddress, readLastPlace, writeLastPlace,
} from '../guides/pageStateCore'
import { useGuide } from '../guides/useGuide'
import { useWideScreen } from '../guides/useWideScreen'
import { DARK_TEACHER_THEME_IDS } from '../../../contexts/teacherThemeCore'
import { useTeacherThemeValue } from '../../../contexts/teacherThemeStore'
import '../guides/teacherGuides.css'

// The learner grades plus the new-curriculum grades whose notes are for
// teachers only (TEACHER_ONLY_NOTE_GRADES), lowest first. The page opens on the
// highest learner grade.
const GRADES = [...new Set([...TEACHER_ONLY_NOTE_GRADES, ...LEARNER_GRADES])].sort((a, b) => a - b).map(String)
const DEFAULT_GRADE = String(LEARNER_GRADES[LEARNER_GRADES.length - 1] || 7)
// How long the page waits for the teacher's classes before opening anyway.
const PROFILE_WAIT_MS = 2500

const loadHeldNotes = () => import('../guides/data/heldNotes.json')
  .then((m) => m.default || [])
  .catch(() => [])

const NOT_FOR_LEARNERS = 'Learners can\'t open this note in ZedExams yet. It is still in its first, shorter form, so their notes list leaves it out. You can teach from the guide, and the first version of the note is under Learner Notes.'

// "1.1 Conversation and Polite Requests" → ['1.1', 'Conversation and …'].
// A title with no leading section number keeps its whole text.
function splitTopicTitle(title) {
  const m = /^(\d+(?:\.\d+)*)\s+(.+)$/.exec(String(title || ''))
  return m ? [m[1], m[2]] : ['', String(title || '')]
}

function TopicList({ notes, selectedId, onPick }) {
  return (
    <nav aria-label="Topics" className="flex flex-col gap-0.5">
      {notes.map((note) => {
        const ready = !!guideKeyForTopic(note)
        const forLearners = note.learnerReady !== false
        const [num, name] = splitTopicTitle(note.title)
        return (
          <button
            key={note.id} type="button" className="tng-topic"
            aria-label={note.title + (ready ? ', with Teacher\'s Guide' : '') + (forLearners ? '' : ', not open to learners yet')}
            aria-current={note.id === selectedId ? 'true' : undefined}
            onClick={() => onPick(note.id)}
          >
            {num ? <span className="tng-topic-num">{num}</span> : null}
            <span className="tng-topic-name">
              {name}
              {ready ? <span className="tng-topic-status">Teacher's Guide{forLearners ? '' : ' · not for learners yet'}</span> : null}
            </span>
          </button>
        )
      })}
    </nav>
  )
}

// Plain / Lines / Squares for both tabs. It is the learner reader's own
// page setting (useReadingPrefs, kept on this device), so it starts on
// Lines like the learner reader, and a choice made here is also the page
// the learner reader opens on, on this device.
function PaperPicker({ value, onPick }) {
  return (
    <div className="tng-paper" role="radiogroup" aria-label="Page">
      <span className="tng-muted tng-paper-label" aria-hidden="true">Page</span>
      {READING_PAGES.map((o) => (
        <button
          key={o.id} type="button" role="radio" className="tng-paper-choice"
          aria-checked={value === o.id} aria-label={o.label} onClick={() => onPick(o.id)}
        >
          <span className={`tng-paper-swatch tng-paper-swatch-${o.id}`} aria-hidden="true" />
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function TeacherNotesGuides() {
  const { currentUser, userProfile, isAdmin } = useAuth()
  const uid = currentUser?.uid || ''
  const { assignments, loading: profileLoading, schoolName } = useTeachingProfile()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const asked = readAddress(params, GRADES)
  const [last, setLast] = useState(() => readLastPlace(uid))
  // Settled once, so a slow profile cannot change the page under the teacher.
  const [openingGrade, setOpeningGrade] = useState(() => (GRADES.includes(last?.grade) ? last.grade : ''))
  const [state, setState] = useState({ grade: '', status: 'loading', notes: [] }) // loading | ready | error
  const [attempt, setAttempt] = useState(0) // "Try again" bumps it
  const [printError, setPrintError] = useState('')
  const [saving, setSaving] = useState(false)
  const wide = useWideScreen()
  const headingRef = useRef(null)
  const listScroll = useRef(0)
  // The note follows the WORKSPACE theme, not the account's reading theme.
  const nightWorkspace = DARK_TEACHER_THEME_IDS.includes(useTeacherThemeValue())
  const [readingPrefs, setReadingPrefs] = useReadingPrefs()
  const page = readingPrefs.page

  useEffect(() => {
    if (openingGrade) return undefined
    const settle = () => setOpeningGrade(gradeFromProfile(assignments, GRADES) || DEFAULT_GRADE)
    if (!profileLoading) { settle(); return undefined }
    const timer = setTimeout(settle, PROFILE_WAIT_MS)
    return () => clearTimeout(timer)
  }, [openingGrade, profileLoading, assignments])

  const grade = asked.grade || openingGrade

  useEffect(() => {
    if (!grade) return undefined
    let live = true
    setState({ grade, status: 'loading', notes: [] })
    Promise.all([
      // A failed read is told apart from a grade with no notes; the held
      // topics ship with the app, so they are listed either way.
      fetchLearnerNotes({ grade, throwOnError: true }).catch(() => null),
      gradeHasHeldGuides(grade) ? loadHeldNotes() : [],
    ]).then(([notes, heldNotes]) => {
      if (!live) return
      const readable = (notes || []).filter((n) => isReaderNote(n.blocks))
      setState({ grade, status: notes ? 'ready' : 'error', notes: withHeldTopics(readable, heldNotes, grade) })
    }).catch(() => {
      if (live) setState({ grade, status: 'error', notes: [] })
    })
    return () => { live = false }
  }, [grade, attempt])

  const status = state.grade === grade ? state.status : 'loading'
  const groups = useMemo(
    () => ownSubjectsFirst(groupNotesBySubject(state.grade === grade ? state.notes : []), assignments, grade),
    [state, grade, assignments],
  )
  const lastHere = last?.grade === grade ? last : null
  // Unless a subject or topic was picked, open on what learners can read.
  const forLearners = (n) => n.learnerReady !== false
  const group = groups.find((g) => asked.topic && g.notes.some((n) => n.id === asked.topic))
    || groups.find((g) => g.subject === (asked.subject || lastHere?.subject))
    || groups.find((g) => g.notes.some(forLearners))
    || groups[0]
    || null
  const topics = group?.notes || []
  const opened = topics.find((n) => n.id === asked.topic) || null
  const lastTopic = topics.find((n) => n.id === lastHere?.topic) || null
  const selected = opened
    || lastTopic
    || topics.find((n) => forLearners(n) && guideKeyForTopic(n))
    || topics.find(forLearners)
    || topics.find((n) => guideKeyForTopic(n))
    || topics[0]
    || null
  // Phone: the topic list and the topic are two screens.
  const showTopic = !!opened
  const guideKey = guideKeyForTopic(selected)
  const learnerReady = !selected || forLearners(selected)
  const endQuiz = useMemo(() => endQuizOf(selected?.blocks), [selected])
  const activeTab = guideKey ? asked.tab : 'notes'
  const { guide, status: guideStatus, retry: retryGuide } = useGuide(
    guideKey, activeTab === 'guide' && (wide || showTopic),
  )

  const go = useCallback((patch, options = { replace: true }) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      return next
    }, options)
  }, [setParams])

  const pickGrade = (g) => go({ grade: g, subject: '', topic: '', tab: '' })
  const pickSubject = (s) => go({ grade, subject: s, topic: '', tab: '' })
  const pickTab = (t) => go({ tab: t === 'notes' ? t : '' })
  const pickTopic = (id) => {
    if (id === asked.topic) return
    if (!showTopic) listScroll.current = window.scrollY
    go({ grade, subject: group.subject, topic: id, tab: '' }, { state: { fromTopics: !asked.topic } })
  }
  // The step behind is the topic list only when the topic was opened from it.
  const backToTopics = () => {
    if (location.state?.fromTopics) navigate(-1)
    else go({ topic: '', tab: '' })
  }

  // Remember what was opened, for the next visit.
  const askedPlace = asked.grade && status === 'ready' && group
    ? `${grade}|${group.subject}|${opened?.id || ''}` : ''
  useEffect(() => {
    if (!askedPlace) return
    const [g, subject, topic] = askedPlace.split('|')
    setLast((prev) => {
      const sameSubject = prev?.grade === g && prev?.subject === subject
      const place = { grade: g, subject, topic: topic || (sameSubject ? prev.topic : '') }
      writeLastPlace(uid, place)
      return place
    })
  }, [askedPlace, uid])

  // Opening a topic starts at its heading; going back to the list returns to
  // where the list was. Not on arrival, where the page opens at its top.
  const openedId = opened?.id || ''
  const shownId = useRef(null)
  useEffect(() => {
    if (status !== 'ready') return
    const before = shownId.current
    shownId.current = openedId
    if (before === null || before === openedId) return
    if (openedId) {
      headingRef.current?.scrollIntoView?.({ block: 'start' })
      headingRef.current?.focus({ preventScroll: true })
    } else if (!wide) {
      window.scrollTo(0, listScroll.current)
    }
  }, [openedId, status, wide])

  const onPrint = async () => {
    setPrintError('')
    if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'teacher_guide', format: 'print' })) return
    try {
      setSaving(printSavesPdf())
      await printGuide(guide, { schoolName })
    } catch (err) {
      setPrintError(err?.message || 'The guide could not be printed. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const teachersOnly = !!grade && isTeacherOnlyNoteGrade(grade)

  return (
    <div className="tng">
      <SeoHelmet title="Notes & Guides" path="/teacher/notes-guides" noIndex />

      <header className={`mb-5 ${showTopic ? 'hidden lg:block' : ''}`}>
        <h1 className="tng-title text-3xl">Notes &amp; Guides</h1>
        <p className="tng-muted mt-1">
          {teachersOnly
            ? `The new curriculum notes for Grade ${grade}.`
            : 'The notes your learners read, with a Teacher\'s Guide for each topic.'}
        </p>
      </header>

      <div className={`mb-4 flex-wrap gap-2 ${showTopic ? 'hidden lg:flex' : 'flex'}`} role="group" aria-label="Grade and subject">
        {GRADES.map((g) => (
          <button key={g} type="button" className="tng-chip" aria-pressed={g === grade} onClick={() => pickGrade(g)}>
            Grade {g}{isTeacherOnlyNoteGrade(g) ? ' · New curriculum' : ''}
          </button>
        ))}
        {groups.map((g) => (
          <button key={g.subject} type="button" className="tng-chip" aria-pressed={g.subject === group?.subject} onClick={() => pickSubject(g.subject)}>
            {g.subject}
          </button>
        ))}
      </div>

      {teachersOnly ? (
        <p className="tng-box tng-box-warn mb-4 font-semibold">
          For teachers only for now. Learners cannot open Grade {grade} notes yet.
        </p>
      ) : null}

      {status === 'error' ? (
        <div className="tng-card mb-5 p-6" role="alert">
          <p className="font-bold">Notes could not load. Check your connection.</p>
          <button type="button" className="tng-btn mt-3" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      ) : null}

      {status === 'loading' ? (
        <div className="tng-card tng-muted p-6" aria-busy="true">Loading the notes…</div>
      ) : !topics.length ? (status === 'error' ? null : (
        <div className="tng-card p-6">
          <p className="font-bold">No notes for Grade {grade} yet.</p>
          <p className="tng-muted mt-1">
            {teachersOnly ? 'Notes show here once they are ready.' : 'Notes show here once they are published for learners.'}
          </p>
        </div>
      )) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside className={`tng-card tng-topics p-3 lg:block lg:w-[280px] lg:flex-none ${showTopic ? 'hidden' : ''}`}>
            <div className="tng-muted px-3 pb-1 pt-1 text-xs font-bold uppercase tracking-wider">
              {group?.subject} · {topics.length} {topics.length === 1 ? 'topic' : 'topics'}
            </div>
            {lastTopic && !wide ? (
              <button type="button" className="tng-btn tng-btn-primary mb-2 w-full" onClick={() => pickTopic(lastTopic.id)}>
                Carry on: {lastTopic.title}
              </button>
            ) : null}
            <TopicList notes={topics} selectedId={wide || showTopic ? selected?.id : ''} onPick={pickTopic} />
          </aside>

          {selected ? (
            <section className={`min-w-0 flex-1 ${showTopic ? '' : 'hidden lg:block'}`}>
              <button type="button" className="tng-btn tng-back mb-3" onClick={backToTopics}>
                ← All topics
              </button>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="tng-muted text-sm">Grade {selected.grade} · {selected.subject}</div>
                  <h2 ref={headingRef} tabIndex={-1} className="tng-title tng-topic-title text-2xl">{selected.title}</h2>
                </div>
                <div role="tablist" aria-label="Notes or guide" className="tng-tabs">
                  <button type="button" role="tab" className="tng-tab" aria-selected={activeTab === 'notes'} onClick={() => pickTab('notes')}>
                    Learner Notes
                  </button>
                  <button
                    type="button" role="tab" className="tng-tab" disabled={!guideKey}
                    aria-selected={activeTab === 'guide'} onClick={() => pickTab('guide')}
                  >
                    Teacher's Guide
                  </button>
                </div>
              </div>

              {!learnerReady ? (
                <div className="tng-box tng-box-warn mb-4" role="note">{NOT_FOR_LEARNERS}</div>
              ) : null}

              <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
                {activeTab === 'guide' ? (
                  <button type="button" className="tng-btn" disabled={!guide || saving} onClick={onPrint}>{saving ? 'Saving…' : printLabel('Print the guide')}</button>
                ) : null}
                <PaperPicker value={page} onPick={(p) => setReadingPrefs({ page: p })} />
              </div>
              {printError ? <p role="alert" className="mb-4 font-semibold">{printError}</p> : null}

              <div role="tabpanel">
                {activeTab === 'guide' && guideStatus === 'error' ? (
                  <div className="tng-card p-6" role="alert">
                    <p className="font-bold">The Teacher's Guide could not open. Check your connection.</p>
                    <button type="button" className="tng-btn mt-3" onClick={retryGuide}>Try again</button>
                  </div>
                ) : activeTab === 'guide' && !guide ? (
                  <div className="tng-card tng-muted p-6" aria-busy="true">Opening the Teacher's Guide…</div>
                ) : activeTab === 'guide' ? (
                  <TeacherGuideView
                    key={selected.id} guide={guide} endQuiz={endQuiz} paper={page}
                    learnerReady={learnerReady}
                    curriculum={teachersOnly ? 'cbc' : 'previous'}
                    onOpenNote={() => pickTab('notes')}
                  />
                ) : (
                  <>
                    {!guideKey ? (
                      <div className="tng-box tng-box-warn mb-4">
                        The Teacher's Guide for this topic is coming. {teachersOnly ? 'The note is below.' : 'The learner note is below.'}
                      </div>
                    ) : null}
                    {/* Plain has no sheet of its own, so it sits in a card. */}
                    <div className={page === 'plain' ? 'tng-note tng-card overflow-hidden p-4' : 'tng-note'}>
                      <BlocksPreview
                        blocks={selected.blocks}
                        paper={page}
                        tone={nightWorkspace ? 'auto' : 'day'}
                        renderQuiz={(block) => (
                          block.quizId ? <TeacherQuizTools quizId={block.quizId} quizTitle={block.quizTitle} /> : null
                        )}
                      />
                    </div>
                  </>
                )}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  )
}
