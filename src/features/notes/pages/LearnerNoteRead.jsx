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
import { Link, useParams, Navigate, useSearchParams } from 'react-router-dom'

import '../../../shared/styles/learnerTheme.css'
import { useOfflineNote } from '../hooks/useOfflineNote'
import { useRecordNoteProgress } from '../hooks/useRecordNoteProgress'
import { NOTE_FORMAT, isHiddenNoteGrade } from '../../../config/curriculum'
import ReaderEngine from '../reader/ReaderEngine'
import { assignRevealSteps, isReaderNote } from '../reader/readerCore'
import { readingForNote, wordClipFor } from '../reader/noteReadings'
import { SITE_ORIGIN, isNativePlatform } from '../../../utils/runtime'
import { useUnlockFlow } from '../../../services/entitlements'
import { useAuth } from '../../../contexts/AuthContext'
import { resolveNotePreview } from '../lib/notePreview'
import NoteContinueLock from '../components/NoteContinueLock'
import { coerceStudyBlocks } from '../lib/studySchema'
import { DOWNLOADS_PATH } from '../../../shared/utils/deviceSpace'
import { SaveOfflineButton } from '../components/SaveOfflineButton'
import { useNextNote } from '../hooks/useNextNote'
import { readLearnStep } from '../lib/learnStep'
import { useNoteResume } from '../hooks/useNoteResume'
import { useNoteQuizScores } from '../hooks/useNoteQuizScores'
import { resolveResume, sectionRecap, endQuizOf } from '../lib/readingResume'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import TopLine from '../../../shared/components/TopLine'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton, { HomeButton } from '../../../shared/components/LearnerBackButton'
import LearnerLoading from '../../../shared/components/LearnerLoading'

/** The page when there is no note to read yet, or none at all. */
function NoteShell({ title, back, children }) {
  return (
    <div className="lhx lhx-bare">
      <SeoHelmet title={title} noIndex />
      <div className="lhx-page">
        <div className="lhx-note-shell-top">
          <LearnerBackButton label={back.label} onClick={back.go} />
          {back.label !== 'Back to Home' && <HomeButton />}
        </div>
        {children}
      </div>
    </div>
  )
}

/** The name they chose in Name & avatar, else their first name. */
function calledName(profile) {
  const chosen = String(profile?.preferredName || '').replace(/\s+/g, ' ').trim()
  return chosen || String(profile?.displayName || '').trim().split(/\s+/)[0]
}

// Keyed on the note id: "Next note" swaps the id under the same
// route, and the reading mode, the sections revealed so far and the progress
// recorder all belong to ONE note and must start again for the next.
export function LearnerNoteRead() {
  const { id } = useParams()
  return <NoteRead key={id} id={id} />
}

function NoteRead({ id }) {
  const back = useBackTo('/notes')
  const [searchParams, setSearchParams] = useSearchParams()
  const { note: found, loading, error } = useOfflineNote(id)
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
  const { canAccessFullContent, userProfile, isAdmin } = useAuth()
  // A hidden grade's note (HIDDEN_NOTE_GRADES) reads as not found, a copy saved
  // on this device included, and records nothing. An admin can still open it.
  const note = found && isHiddenNoteGrade(found.grade) && !isAdmin ? null : found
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
  // With the note's name, so the downloads page can say whose reading it is.
  const reading = useMemo(() => {
    const found = readingForNote(note, { native: isNativePlatform(), origin: SITE_ORIGIN })
    return found && { ...found, title: note.title || '' }
  }, [note])
  // Listen is part of the paid note, on every note: a learner without full
  // access keeps the button and gets the plan sheet when they press it. The
  // recording itself sits in locked Storage (noteAudioStore).
  const listenLocked = !fullAccess
  const unlockListen = useCallback(() => {
    requestUnlock('NOTES_LISTEN', { screen: 'note-reader', noteId: id })
  }, [requestUnlock, id])
  const wordClip = useCallback((key) => wordClipFor(note, key), [note])
  // Looked for only once the learner is at the end of the note.
  const [ended, setEnded] = useState(false)
  const nextNote = useNextNote(note, ended)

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
    // The way back works while the note is on its way: on a slow connection
    // that can be long enough for a learner to change their mind.
    return (
      <NoteShell title="Note" back={back}>
        <TopLine fixed label="Loading note" />
        <LearnerLoading label="Opening your note…" onRetry={() => window.location.reload()} />
      </NoteShell>
    )
  }

  if (error && !note) {
    // A read that FAILED (offline and never saved for offline, a network
    // error) is not a removed note. It used to share the "Note not found /
    // may have been removed" screen below, which told an offline learner
    // their note was gone.
    return (
      <NoteShell title="Note couldn't load" back={back}>
        <div className="lhx-card" role="alert" style={{ padding: 20, textAlign: 'center' }}>
          <h1 className="lhx-back-title" style={{ marginBottom: 6 }}>This note couldn&rsquo;t load</h1>
          <p className="lhx-back-sub">
            Check your connection and try again. Notes you save for offline open without a connection.
          </p>
          <div className="lhx-popup-actions">
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => window.location.reload()}>
              Try again
            </button>
            <Link to={DOWNLOADS_PATH} className="lhx-btn lhx-btn-second lhx-btn-block">See saved notes</Link>
          </div>
        </div>
      </NoteShell>
    )
  }

  if (!note) {
    return (
      <NoteShell title="Note not found" back={back}>
        <div className="lhx-card" style={{ padding: 20, textAlign: 'center' }}>
          <h1 className="lhx-back-title" style={{ marginBottom: 6 }}>Note not found</h1>
          <p className="lhx-back-sub">This note may have been unpublished or removed.</p>
          <div className="lhx-popup-actions">
            <Link to="/notes" replace className="lhx-btn lhx-btn-primary lhx-btn-block">See all notes</Link>
          </div>
        </div>
      </NoteShell>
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
          onBack={back.go}
          backLabel={back.label}
          name={calledName(userProfile)}
          nextNote={nextNote}
          onEnd={setEnded}
          previewLimit={preview.limit}
          lockSlot={preview.locked ? <NoteContinueLock noteId={id} lockedSections={preview.lockedSections} onBack={back.go} backLabel={back.label} /> : null}
          reading={reading}
          listenLocked={listenLocked}
          onListenLocked={unlockListen}
          wordClip={wordClip}
          footer={<SaveOfflineButton note={note} />}
        />
      </>
    )
  }

  // Every other format is retired from the learner path (step 8).
  return (
    <NoteShell title={note.title || 'Note'} back={back}>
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
        <div className="lhx-popup-actions">
          <Link to="/notes" replace className="lhx-btn lhx-btn-primary lhx-btn-block">See all notes</Link>
        </div>
      </div>
    </NoteShell>
  )
}
