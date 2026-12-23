import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../lessonPlayer.css'
import { ChevronLeft, ChevronRight, Maximize2, Volume2, Eye, EyeOff } from '../../../shared/components/icons'
import { useFirestore } from '../../../hooks/useFirestore'
import { useAuth } from '../../../contexts/AuthContext'
import SlideRenderer from '../components/SlideRenderer'
import LessonCompleteScreen from '../components/LessonCompleteScreen'
import PowerPointViewerPlayer from '../components/PowerPointViewerPlayer'
import { convertQuickLessonToSlides } from '../lib/quickLessonConverter'
import { ensureEndSlide, getSlideAnswers } from '../lib/lessonConstants'
import { slideToSpeechText } from '../lib/slideSpeech'
import useLessonResume from '../lib/lessonResume'
import Icon from '../../../shared/components/Icon'
import Skeleton from '../../../shared/components/Skeleton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useToast } from '../../../shared/components/Toast'
import { DEVICE_VOICE_MISSING, deviceVoiceUsable } from '../../../utils/deviceVoice'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { useGoBack } from '../../../shared/hooks/useGoBack'

function AnswersPanel({ answers }) {
  if (!answers.length) {
    return (
      <div className="lhx-card zs-lp-answers">
        <p className="zs-lp-answers-h">No activity answers have been added yet.</p>
        <p className="zs-lp-sub">The teacher can add answers inside question and activity slides.</p>
      </div>
    )
  }

  return (
    <div className="lhx-card zs-lp-answers">
      <h2 className="zs-lp-answers-h">Activity answers</h2>
      <div className="zs-lp-answer-list">
        {answers.map((answer, index) => (
          <div key={answer.id || answer.slideId || index} className="zs-lp-answer">
            <p className="zs-lp-answer-k">Activity {index + 1}</p>
            <p className="zs-lp-answer-q">{answer.prompt}</p>
            <p className="zs-lp-answer-a"><strong>Answer:</strong> {answer.answer}</p>
            {answer.explanation && <p className="zs-lp-sub">{answer.explanation}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * `preview` is a teacher looking at a lesson of their own
 * (/teacher/lessons/:lessonId): nothing is recorded as learning, and the way
 * out leads back to their lessons.
 */
export default function LessonPlayer({ preview = false }) {
  const { lessonId } = useParams()
  const goBack = useGoBack(preview ? '/teacher/lessons' : '/notes')
  const backLabel = preview ? 'Back to my lessons' : 'Back to Notes'
  const deckRef = useRef(null)
  const { getLessonById } = useFirestore()
  const { currentUser } = useAuth()
  const toast = useToast()

  const [lesson, setLesson] = useState(null)
  const [loading, setLoading] = useState(true)
  // The read failed, which is not the same as the lesson being gone.
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [index, setIndex] = useState(0)
  const [complete, setComplete] = useState(false)
  const [showAnswers, setShowAnswers] = useState(false)
  const [teacherMode, setTeacherMode] = useState(false)
  // Read-aloud (Web Speech API). Feature-detected so the button degrades
  // gracefully on browsers without SpeechSynthesis (e.g. some WebViews).
  const [speaking, setSpeaking] = useState(false)
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setLoadFailed(false)
      try {
        const data = await getLessonById(lessonId, { throwOnError: true })
        if (cancelled) return
        setLesson(data)
      } catch (err) {
        console.error('LessonPlayer load failed', err)
        if (!cancelled) {
          setLesson(null)
          setLoadFailed(true)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [lessonId, getLessonById, attempt])

  const isPresentation = lesson?.mode === 'pptx_viewer' || lesson?.creationMode === 'pptx_viewer'
  const slides = useMemo(() => {
    if (!lesson || isPresentation) return []
    if (lesson.slides?.length) return ensureEndSlide(lesson.slides)
    return convertQuickLessonToSlides({ title: lesson.title, topic: lesson.topic, content: lesson.content || '' })
  }, [lesson, isPresentation])
  // A PowerPoint lesson is drawn by its own player, but its position lives here
  // so it resumes and counts as finished like any other lesson. A deck shown in
  // the web viewer has no slide images: it can be finished, not paged.
  const slideCount = isPresentation ? (lesson.presentation?.slideImages || []).length : slides.length
  const playable = slideCount > 0 || Boolean(isPresentation && lesson.presentation?.sourceUrl)

  const answers = useMemo(() => lesson?.answers?.length ? lesson.answers : getSlideAnswers(slides), [lesson, slides])
  // Dashboard "Continue Lesson" resume: records opened / position /
  // completed into noteProgress (resourceType 'lesson') — at most three
  // writes per viewing session, never per slide tap.
  useLessonResume({
    uid: preview ? null : currentUser?.uid || null,
    lesson,
    index,
    slideCount,
    complete,
  })
  const activeSlide = slides[index]
  const progress = complete ? 100 : slides.length ? Math.round(((index + 1) / slides.length) * 100) : 0

  // Resume where the learner left off. Slide lessons previously always started
  // at slide 1 and tracked no progress, so anyone interrupted on a phone (a
  // call, a dropped connection, closing the tab) restarted the whole lesson.
  // Persist the current slide + completion in localStorage, scoped to the
  // learner's uid so a shared device doesn't leak one learner's position to
  // another. Mirrors the PDF viewer's resume approach.
  const [hydrated, setHydrated] = useState(false)
  const progressKey = lessonId ? `examprep:lesson:progress:${lessonId}:${currentUser?.uid || 'anon'}` : null

  useEffect(() => {
    if (hydrated || !progressKey || !playable) return
    try {
      const raw = localStorage.getItem(progressKey)
      if (raw) {
        const saved = JSON.parse(raw)
        if (saved?.complete) {
          setComplete(true)
        } else {
          const savedIndex = Number(saved?.index)
          if (Number.isInteger(savedIndex) && savedIndex > 0) {
            setIndex(Math.min(savedIndex, Math.max(0, slideCount - 1)))
          }
        }
      }
    } catch {
      // Corrupt/blocked storage — just start from the beginning.
    }
    setHydrated(true)
  }, [hydrated, progressKey, playable, slideCount])

  useEffect(() => {
    // Only write after hydration so the restore above isn't clobbered by an
    // initial index=0 write in the same commit.
    if (!hydrated || !progressKey || !playable) return
    try {
      localStorage.setItem(progressKey, JSON.stringify({ index, complete, savedAt: Date.now() }))
    } catch {
      // Quota/private-mode — resume is best-effort, never fatal.
    }
  }, [index, complete, hydrated, progressKey, playable])

  useEffect(() => {
    function handleKey(event) {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName)) return
      if (!slideCount) return
      if (event.key === 'ArrowRight') goNext()
      if (event.key === 'ArrowLeft') goPrevious()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
    // goNext/goPrevious are local closures recreated each render; we re-bind
    // the keydown listener only when the navigable state actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, index, slideCount])

  function stopSpeaking() {
    window.speechSynthesis?.cancel()
    setSpeaking(false)
  }

  // Stop narration whenever the learner leaves the current slide (navigate or
  // finish) and when the player unmounts, so a voice never keeps reading a
  // slide that's no longer on screen.
  useEffect(() => {
    window.speechSynthesis?.cancel()
    setSpeaking(false)
  }, [index, complete])

  useEffect(() => () => {
    window.speechSynthesis?.cancel()
  }, [])

  function handleReadAloud() {
    if (!speechSupported) {
      toast.info('Read-aloud is not supported on this browser.')
      return
    }
    // The Android app's WebView may have the speech API but no voice, so a
    // tap would show "Stop reading" and play nothing.
    if (!speaking && !deviceVoiceUsable()) {
      toast.info(DEVICE_VOICE_MISSING)
      return
    }
    const synth = window.speechSynthesis
    if (speaking) {
      stopSpeaking()
      return
    }
    const text = slideToSpeechText(activeSlide, { showAnswer: showAnswers })
    if (!text) {
      toast.info('There is nothing to read on this slide.')
      return
    }
    synth.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    synth.speak(utterance)
    setSpeaking(true)
  }

  function goNext() {
    setShowAnswers(false)
    if (complete) return
    if (index >= slideCount - 1) {
      setComplete(true)
      return
    }
    setIndex(current => Math.min(slideCount - 1, current + 1))
  }

  function goPrevious() {
    setShowAnswers(false)
    if (complete) {
      setComplete(false)
      return
    }
    setIndex(current => Math.max(0, current - 1))
  }

  function replay() {
    setIndex(0)
    setComplete(false)
    setShowAnswers(false)
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement && deckRef.current?.requestFullscreen) {
        await deckRef.current.requestFullscreen()
      } else if (document.exitFullscreen) {
        await document.exitFullscreen()
      }
    } catch (error) {
      console.warn('Fullscreen unavailable:', error)
    }
  }

  if (loading) {
    return (
      <div className="lhx lhx-bare zs-lp">
        <SeoHelmet title="Lesson" path={`/lessons/${lessonId}`} noIndex />
        <div className="lhx-page zs-lp-page">
          <Skeleton height={32} width="66%" className="rounded-xl" />
          <Skeleton height={420} className="rounded-3xl" />
        </div>
      </div>
    )
  }

  if (!lesson && loadFailed) {
    return (
      <div className="lhx lhx-bare zs-lp">
        <SeoHelmet title="Lesson" path={`/lessons/${lessonId}`} noIndex />
        <div className="lhx-page zs-lp-page">
          <div className="lhx-back-row">
            <LearnerBackButton label={backLabel} onClick={goBack} />
          </div>
          <div className="lhx-card zs-lp-missing" role="alert">
            <h1 className="zs-lp-h1">This lesson could not load</h1>
            <p className="zs-lp-sub">Check your internet connection, then try again.</p>
            <button type="button" className="lhx-btn lhx-btn-primary" onClick={() => setAttempt(n => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!lesson) {
    return (
      <div className="lhx lhx-bare zs-lp">
        <SeoHelmet title="Lesson not found" path={`/lessons/${lessonId}`} noIndex />
        <div className="lhx-page zs-lp-page">
          <div className="lhx-back-row">
            <LearnerBackButton label={backLabel} onClick={goBack} />
          </div>
          <div className="lhx-card zs-lp-missing">
            <h1 className="zs-lp-h1">Lesson not found</h1>
            <p className="zs-lp-sub">This lesson may have been moved or taken down.{!preview && ' Your notes are still on the Notes tab.'}</p>
          </div>
        </div>
      </div>
    )
  }

  if (isPresentation) {
    return (
      <>
        <SeoHelmet title={lesson.title || 'Lesson'} path={`/lessons/${lessonId}`} noIndex />
        <PowerPointViewerPlayer
          lesson={lesson}
          preview={preview}
          index={index}
          complete={complete}
          showAnswers={showAnswers}
          onNext={goNext}
          onPrevious={goPrevious}
          onReplay={replay}
          onFinish={() => setComplete(true)}
          onShowAnswers={() => setShowAnswers(true)}
        />
      </>
    )
  }

  const facts = [lesson.subject, lesson.topic].filter(Boolean).join(' · ')
  const isLast = index >= slides.length - 1 && !complete

  return (
    <div className="lhx lhx-bare zs-lp">
      <SeoHelmet title={lesson.title || 'Lesson'} path={`/lessons/${lessonId}`} noIndex />
      <div className="lhx-page zs-lp-page">
        <div className="lhx-back-row">
          <LearnerBackButton label={backLabel} onClick={goBack} />
        </div>

        <header className="zs-lp-head">
          {facts && <p className="zs-lp-kicker">{facts}</p>}
          <h1 className="zs-lp-h1">{lesson.title}</h1>
          {lesson.grade && <p className="zs-lp-sub">Grade {lesson.grade}</p>}
        </header>

        <div className="zs-lp-tools">
          <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-white" onClick={handleReadAloud} aria-pressed={speaking}>
            <Icon as={Volume2} size="sm" /> {speaking ? 'Stop reading' : 'Read aloud'}
          </button>
          <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-white" onClick={toggleFullscreen}>
            <Icon as={Maximize2} size="sm" /> Full screen
          </button>
          <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-white" onClick={() => setTeacherMode(value => !value)} aria-pressed={teacherMode}>
            {teacherMode ? 'Hide teacher notes' : 'Teacher notes'}
          </button>
        </div>

        <div ref={deckRef} className="lhx-card zs-lp-deck">
          <div className="zs-lp-progress">
            <div className="zs-lp-track" aria-hidden="true">
              <div className="zs-lp-fill" style={{ width: `${progress}%` }} />
            </div>
            <span className="zs-lp-count">{complete ? 'Done' : `Slide ${index + 1} of ${slides.length}`}</span>
          </div>

          {complete ? (
            <LessonCompleteScreen
              lesson={lesson}
              preview={preview}
              onReplay={replay}
              onCheckAnswers={() => setShowAnswers(true)}
            />
          ) : (
            <div className="animate-fade-in">
              <SlideRenderer lesson={lesson} slide={activeSlide} index={index} total={slides.length} showAnswer={showAnswers} />
              {teacherMode && activeSlide?.teacherNotes && (
                <div className="zs-lp-notes">
                  <p className="zs-lp-notes-h">Teacher notes</p>
                  <p className="zs-lp-notes-p">{activeSlide.teacherNotes}</p>
                </div>
              )}
            </div>
          )}

          <div className="zs-lp-nav">
            <button type="button" className="lhx-btn lhx-btn-white" onClick={goPrevious} disabled={!complete && index === 0}>
              <Icon as={ChevronLeft} size="sm" /> Back
            </button>
            {!complete && activeSlide?.type === 'question' && (
              <button type="button" className="lhx-btn lhx-btn-soft" onClick={() => setShowAnswers(value => !value)}>
                <Icon as={showAnswers ? EyeOff : Eye} size="sm" /> {showAnswers ? 'Hide answer' : 'Check answer'}
              </button>
            )}
            {!complete && (
              <button type="button" className="lhx-btn lhx-btn-primary" onClick={goNext}>
                {isLast ? 'Finish lesson' : 'Next'} <Icon as={ChevronRight} size="sm" />
              </button>
            )}
          </div>
        </div>

        {showAnswers && complete && <AnswersPanel answers={answers} />}
      </div>
    </div>
  )
}
