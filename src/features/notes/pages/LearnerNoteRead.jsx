// src/features/notes/pages/LearnerNoteRead.jsx
//
// /notes/:id — the learner note view (learner redesign step 8).
//
// One reading experience: reader-format study notes render full-screen
// through the prototype reader engine (Learn/Revise). Everything else
// is retired — the redesign removed the old note formats from the
// learner path, so a stale link or a not-yet-regenerated doc gets a
// warm handoff back to the revision hub instead of the legacy reader.
// (Slide-based docs still hand off to /lessons, and admin surfaces
// keep their own editors/previews for every format.)

import { useCallback, useMemo, useState } from 'react'
import { useNavigate, useParams, Navigate, useSearchParams } from 'react-router-dom'

import '../../../shared/styles/learnerTheme.css'
import { useOfflineNote } from '../hooks/useOfflineNote'
import { useRecordNoteProgress } from '../hooks/useRecordNoteProgress'
import { NOTE_FORMAT } from '../../../config/curriculum'
import ReaderEngine from '../reader/ReaderEngine'
import { assignRevealSteps, isReaderNote } from '../reader/readerCore'
import { readingForNote, wordClipFor } from '../reader/noteReadings'
import { SITE_ORIGIN, isNativePlatform } from '../../../utils/runtime'
import { useUnlockFlow } from '../../../services/entitlements'
import { useAuth } from '../../../contexts/AuthContext'
import { resolveNotePreview } from '../lib/notePreview'
import NoteContinueLock from '../components/NoteContinueLock'
import { coerceStudyBlocks } from '../lib/studySchema'
import { SaveOfflineButton } from '../components/SaveOfflineButton'
import NextNoteCard from '../components/NextNoteCard'
import { readLearnStep } from '../lib/learnStep'
import { useNoteResume } from '../hooks/useNoteResume'
import { useNoteQuizScores } from '../hooks/useNoteQuizScores'
import { resolveResume, sectionRecap, endQuizOf } from '../lib/readingResume'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import TopLine from '../../../shared/components/TopLine'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'

function HubShell({ title, children }) {
  const goUp = useGoUp('/notes')
  return (
    <div className="lhx lhx-bare">
      <SeoHelmet title={title} noIndex />
      <div className="lhx-page">
        <div className="lhx-back-row">
          <LearnerBackButton label="Back to Notes" onClick={goUp} />
        </div>
        {children}
      </div>
    </div>
  )
}

// Keyed on the note id: "Read the next note" swaps the id under the same
// route, and the reading mode, the sections revealed so far and the progress
// recorder all belong to ONE note and must start again for the next.
export function LearnerNoteRead() {
  const { id } = useParams()
  return <NoteRead key={id} id={id} />
}

function NoteRead({ id }) {
  const navigate = useNavigate()
  const goUp = useGoUp('/notes')
  const [searchParams, setSearchParams] = useSearchParams()
  const { note, loading, error } = useOfflineNote(id)
  // ONE check opens the whole note, its end quiz, the quizzes and the exams:
  // AuthContext's canAccessFullContent (hasPremiumAccess). The quiz runner
  // opens a note's quiz only for this flag, and the Firestore rules hold its
  // questions to the same check (hasValidEntitlement).
  //
  // The note used to unlock on planState.unlocked instead, which stays true
  // for the 3 grace days after a plan ends, and also for a paid flag with no
  // expiry date saved. So a learner whose plan had ended met the 30-question
  // limit on quizzes and a locked exam, yet still read every note in full,
  // the ones saved for offline included. Reading the same flag as the quizzes
  // means a note locks the moment the quizzes do, online or offline.
  const { canAccessFullContent } = useAuth()
  const fullAccess = Boolean(canAccessFullContent)
  const quizOpen = fullAccess
  const { requestUnlock } = useUnlockFlow()

  // Which doorway the learner is standing in. Seeded from `?mode=` (the
  // Notes tab deep-links to Revise) and then owned by the reader's own
  // segment control, which reports back through onModeChange.
  const [mode, setMode] = useState(searchParams.get('mode') === 'revise' ? 'revise' : 'learn')

  // Furthest Learn section reached on this device. The account's copy
  // (useNoteResume, below) is merged in once the note's shape is known.
  const localStep = useMemo(() => readLearnStep(id), [id])

  const handleModeChange = useCallback((next) => {
    setMode(next)
    // Keep the URL honest so a share/refresh reopens the same doorway.
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next === 'revise') p.set('mode', 'revise')
        else p.delete('mode')
        return p
      },
      { replace: true },
    )
  }, [setSearchParams])

  const studyData = useMemo(
    () => (note?.noteFormat === NOTE_FORMAT.STUDY ? coerceStudyBlocks(note.blocks) : null),
    [note],
  )

  // Free preview: a learner without an active plan (never paid, or a plan
  // that has ended) reads the first sections and meets the lock at the end
  // of them (NOTES_CONTINUE). Paid, trial, lifetime and staff accounts read
  // the whole note.
  const fullMaxStep = useMemo(() => (studyData ? assignRevealSteps(studyData).maxStep : 0), [studyData])
  const preview = useMemo(
    () => resolveNotePreview(fullMaxStep, fullAccess),
    [fullMaxStep, fullAccess],
  )

  // The sections this learner may pace through (a locked note stops at
  // its free preview).
  const pacedMax = preview.limit == null ? fullMaxStep : Math.min(fullMaxStep, preview.limit)

  // Where they stopped — this device and their account — and whether to
  // ask "carry on or start over?". Asked only when opening in Learn.
  const recording = mode === 'learn'
  const { remote, settled: resumeSettled, recordStep } = useNoteResume(id, note, { record: recording })
  const resume = useMemo(
    () => resolveResume({ localStep, remote, maxStep: pacedMax }),
    [localStep, remote, pacedMax],
  )
  const resumeRecap = useMemo(
    () => (resume.ask ? sectionRecap(studyData, resume.step) : null),
    [resume.ask, resume.step, studyData],
  )
  // The learner's best on this note's quiz, so a second visit reads "try again".
  const quizScores = useNoteQuizScores()
  const endQuiz = useMemo(() => {
    const q = endQuizOf(studyData)
    if (!q) return q
    if (!quizOpen) return { ...q, locked: true }
    const best = quizScores.get(q.quizId)
    return best?.totalMarks != null && best.score != null ? { ...q, best } : q
  }, [studyData, quizOpen, quizScores])
  // The blocks the reader shows. When the quiz cannot open, its in-note
  // button and the side panel's are left out (their block renders nothing
  // without a quizId); the end card offers the plan instead.
  const readerBlocks = useMemo(
    () => (quizOpen || !studyData
      ? studyData
      : studyData.map((b) => (b && b.type === 'quiz' ? { ...b, quizId: '' } : b))),
    [studyData, quizOpen],
  )
  const unlockQuiz = useCallback(() => {
    requestUnlock('FULL_ACCESS', { screen: 'note-reader', noteId: id })
  }, [requestUnlock, id])
  const reading = useMemo(() => readingForNote(note, { native: isNativePlatform(), origin: SITE_ORIGIN }), [note])
  // Listen is part of the paid note, on every note: a learner without full
  // access keeps the button and gets the plan sheet when they press it. The
  // recording itself sits in locked Storage (noteAudioStore).
  const listenLocked = !fullAccess
  const unlockListen = useCallback(() => {
    requestUnlock('NOTES_LISTEN', { screen: 'note-reader', noteId: id })
  }, [requestUnlock, id])
  const wordClip = useCallback((key) => wordClipFor(note, key), [note])

  // Furthest section revealed so far (the resume point counts: those
  // sections were revealed on an earlier visit). The note completes only
  // once this reaches the last section.
  const [reachedThisVisit, setReachedThisVisit] = useState(0)
  const reached = Math.max(resume.step, reachedThisVisit)
  const handleStepReached = useCallback((step) => {
    setReachedThisVisit((r) => Math.max(r, step))
    recordStep(step, fullMaxStep)
  }, [recordStep, fullMaxStep])

  // Records opened / sections / completed for the signed-in learner —
  // in LEARN mode only. Revising is not re-learning: a scroll to the
  // bottom of the flat revise view is not evidence the guided pass was
  // made, and counting it would mark a never-taught topic complete.
  // A locked note (free preview) keeps the learner's place, so Home and the
  // Notes page can bring them back to it, but reaching the end of the preview
  // is not having read the note: `canFinish` stops it ever being completed.
  // A paced (reader) note completes only once its last section has been
  // revealed — not when the bottom of section 1 scrolls into view.
  const pacedNote = Boolean(studyData && isReaderNote(studyData) && fullMaxStep > 0)
  useRecordNoteProgress(
    recording && note?.noteFormat ? note : null,
    { paced: pacedNote ? { reached, maxStep: fullMaxStep } : null, canFinish: !preview.locked },
  )

  // Wait (briefly — the read gives up after a moment) for the account's
  // resume point: the reader opens at it, so it must be known first.
  if (loading || (note && !resumeSettled)) {
    // A skeleton of the note rather than a 20px spinner in the middle of a
    // blank screen. This is the screen the whole funnel exists to reach,
    // and on a slow Zambian connection its loading state is a real part of
    // reading a note — a shape that becomes the note reads as the page
    // arriving; a lone spinner reads as a wait of unknown length.
    // `aria-busy` + the status line are what a screen reader gets, since
    // the bars themselves are decorative.
    return (
      <div className="lhx lhx-bare" style={{ minHeight: '100vh' }} aria-busy="true">
        <SeoHelmet title="Note" noIndex />
        <TopLine fixed label="Loading note" />
        {/* `paddingBottom: 0` overrides the column's tab-bar clearance —
            the reader mounts bare (no nav to clear), so the default would
            add 138px of empty scroll under a loading state. */}
        <div className="lhx-page" style={{ paddingTop: 18, paddingBottom: 0 }}>
          <div className="lhx-card" style={{ padding: 20 }}>
            <span className="sr-only" role="status">Loading note…</span>
            {/* Kicker, title, then body — the note's own shape. */}
            <div className="lhx-skel" style={{ height: 11, width: '28%', marginBottom: 14 }} aria-hidden="true" />
            <div className="lhx-skel" style={{ height: 24, width: '75%', marginBottom: 20 }} aria-hidden="true" />
            {/* Written out rather than imported: `SectionSkeleton` lives
                in features/learnerHome, and features/notes reaching into
                a sibling feature is the edge `test:import-boundaries`
                records as debt. Seven bars is a paragraph's worth. */}
            {[100, 96, 99, 92, 97, 88, 55].map((w, i) => (
              <div key={i} className="lhx-skel" style={{ height: 13, width: `${w}%`, marginBottom: 10 }} aria-hidden="true" />
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (error && !note) {
    // A read that FAILED (offline and never saved for offline, a network
    // error) is not a removed note. It used to share the "Note not found /
    // may have been removed" screen below, which told an offline learner
    // their note was gone.
    return (
      <HubShell title="Note couldn't load">
        <div className="lhx-card" role="alert" style={{ padding: 20, textAlign: 'center' }}>
          <h1 className="lhx-back-title" style={{ marginBottom: 6 }}>This note couldn&rsquo;t load</h1>
          <p className="lhx-back-sub">
            Check your connection and try again. Notes you save for offline open without a connection.
          </p>
          <div style={{ height: 14 }} />
          <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => window.location.reload()}>
            Try again
          </button>
          <div style={{ height: 8 }} />
          <button type="button" className="lhx-btn lhx-btn-soft lhx-btn-block" onClick={() => navigate('/notes')}>
            Back to Notes
          </button>
        </div>
      </HubShell>
    )
  }

  if (!note) {
    return (
      <HubShell title="Note not found">
        <div className="lhx-card" style={{ padding: 20, textAlign: 'center' }}>
          <h1 className="lhx-back-title" style={{ marginBottom: 6 }}>Note not found</h1>
          <p className="lhx-back-sub">This note may have been unpublished or removed.</p>
          <div style={{ height: 14 }} />
          <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => navigate('/notes')}>
            Back to Notes
          </button>
        </div>
      </HubShell>
    )
  }

  // Slide-based docs landed here from an old bookmark — hand them off to
  // the lessons viewer so they don't render as broken notes.
  if (!note.noteFormat && Array.isArray(note.slides) && note.slides.length > 0) {
    return <Navigate to={`/lessons/${id}`} replace />
  }

  // The one learner reading experience: the prototype reader engine.
  if (note.noteFormat === NOTE_FORMAT.STUDY && isReaderNote(studyData)) {
    const kicker = [note.subject, note.grade ? `GRADE ${note.grade}` : null]
      .filter(Boolean).join(' · ').toUpperCase()
    return (
      <>
        <SeoHelmet title={note.title || 'Note'} path={`/notes/${id}`} noIndex />
        <ReaderEngine
          note={{ title: note.title, kicker }}
          blocks={readerBlocks}
          initialMode={mode}
          resumeStep={resume.step}
          askResume={resume.ask}
          resumeRecap={resumeRecap}
          endQuiz={endQuiz}
          completed={remote?.status === 'completed'}
          onUnlockQuiz={unlockQuiz}
          onStepReached={handleStepReached}
          onModeChange={handleModeChange}
          onBack={goUp}
          previewLimit={preview.limit}
          lockSlot={preview.locked ? <NoteContinueLock noteId={id} lockedSections={preview.lockedSections} onBack={goUp} /> : null}
          reading={reading}
          listenLocked={listenLocked}
          onListenLocked={unlockListen}
          wordClip={wordClip}
          footer={(
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <NextNoteCard note={note} />
              <SaveOfflineButton note={note} />
            </div>
          )}
        />
      </>
    )
  }

  // Every other format is retired from the learner path (step 8).
  return (
    <HubShell title={note.title || 'Note'}>
      <div className="lhx-card" style={{ padding: 20, textAlign: 'center' }}>
        <img
          src="/images/characters/poses/zed-thinking.webp"
          alt=""
          aria-hidden="true"
          style={{ width: 96, height: 120, objectFit: 'contain', margin: '0 auto 10px' }}
        />
        <h1 className="lhx-back-title" style={{ marginBottom: 6 }}>{note.title || 'This note'}</h1>
        <p className="lhx-back-sub" style={{ maxWidth: 300, margin: '0 auto' }}>
          This note is being rebuilt into the new reading experience — it
          will be back in the Notes tab soon, better than before.
        </p>
        <div style={{ height: 16 }} />
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => navigate('/notes')}>
          See available notes
        </button>
      </div>
    </HubShell>
  )
}
