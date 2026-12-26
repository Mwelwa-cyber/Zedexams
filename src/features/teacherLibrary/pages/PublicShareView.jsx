import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { LessonPlanView } from '../../lessonPlanStudio'
import { WorksheetView } from '../../worksheet'
import { FlashcardsView } from '../../flashcards'
import { SchemeOfWorkView } from '../../schemeOfWork'
import { WeeklyForecastView } from '../../weeklyForecast'
import { RecordOfWorkView } from '../../recordOfWork'
import { RubricView } from '../../rubric'
import { NotesView } from '../../teacherNotes'
import { HomeworkView } from '../../homework'
import LessonActivitiesView from '../../../shared/components/LessonActivitiesView'
import { SbaTaskView, SbaPlanView } from '../../sba'
import { MarkScheduleView } from '../../markSchedule'
import { ClassTimetableView } from '../../classTimetable'
import AssessmentPaperView from '../components/AssessmentPaperView'
import Logo from '../../../shared/components/Logo'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { paperWithHeader } from '../lib/savedPaper'
import { withoutPupilNames } from '../../../utils/sharePrivacy'
import { siteOrigin } from '../../../utils/runtime'

const TOOL_LABEL = {
  lesson_plan:       'Lesson plan',
  worksheet:         'Worksheet',
  flashcards:        'Flashcards',
  scheme_of_work:    'Scheme of work',
  weekly_forecast:   'Weekly forecast',
  record_of_work:    'Record of work',
  rubric:            'Rubric',
  notes:             'Notes',
  homework:          'Homework',
  lesson_activities: 'Exercise & Homework',
  sba_task:          'SBA Task',
  sba_plan:          'SBA Year Plan',
  mark_schedule:     'Mark Schedule',
  sba_mark_sheet:    'SBA Mark Sheet',
  class_timetable:   'Class Timetable',
  assessment:        'Test Paper',
  exam_paper:        'Exam Paper',
}

/**
 * PublicShareView — public, read-only viewer for a teacher-published plan.
 *
 * Route: /share/:token   (no auth required)
 * Reads /shares/{token}. If revokedAt is set, shows a revoked message
 * rather than leaking stale content. Otherwise renders the frozen snapshot
 * of the plan the teacher shared at publish-time.
 *
 * Intentionally light chrome — no nav, no toolbar — so the page prints
 * nicely and reads as a focused document, not an app screen.
 */
export default function PublicShareView() {
  const { token } = useParams()
  const [status, setStatus] = useState('loading')  // loading | ready | revoked | notfound | error
  const [share, setShare] = useState(null)

  useEffect(() => {
    if (!token) { setStatus('notfound'); return }
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDoc(doc(db, 'shares', token))
        if (cancelled) return
        if (!snap.exists()) { setStatus('notfound'); return }
        const data = snap.data()
        if (data.revokedAt) { setStatus('revoked'); return }
        setShare({ id: snap.id, ...data })
        setStatus('ready')
      } catch (err) {
        if (!cancelled) {
          console.error('share load error', err)
          setStatus('error')
        }
      }
    })()
    return () => { cancelled = true }
  }, [token])

  const seoReady = status === 'ready' && share
  const seoTitle = seoReady ? share.title : 'Shared teacher resource'
  const seoDescription = seoReady
    ? `${TOOL_LABEL[share.tool] || 'Teacher resource'} shared from ZedExams. Open the link to view the full plan.`
    : 'A teacher resource shared from ZedExams.'

  return (
    <div className="min-h-screen bg-slate-50 print:bg-white">
      <SeoHelmet
        title={seoTitle}
        description={seoDescription}
        path={`/share/${token || ''}`}
        type="article"
        noIndex={!seoReady}
      />
      {/* Minimal header — logo + "view on ZedExams" link */}
      <header className="bg-white border-b theme-border print:hidden">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <Logo />
            <span className="hidden sm:inline text-xs font-bold text-slate-500">Shared teacher resource</span>
          </Link>
          <Link to="/" className="text-xs font-black text-orange-600 hover:underline">
            About ZedExams →
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 print:py-0 print:px-0">
        {status === 'loading' && (
          <div className="py-20 text-center text-slate-500 text-sm">Loading…</div>
        )}
        {status === 'notfound' && (
          <div className="py-20 text-center">
            <h1 className="text-2xl font-black text-slate-800 mb-2">Share link not found</h1>
            <p className="text-sm text-slate-500">This link may have been mistyped, or the teacher may have revoked it.</p>
          </div>
        )}
        {status === 'revoked' && (
          <div className="py-20 text-center">
            <h1 className="text-2xl font-black text-slate-800 mb-2">This share has been revoked</h1>
            <p className="text-sm text-slate-500">The teacher turned off public access to this plan.</p>
          </div>
        )}
        {status === 'error' && (
          <div className="py-20 text-center">
            <h1 className="text-2xl font-black text-slate-800 mb-2">Couldn't load this share</h1>
            <p className="text-sm text-slate-500">Please try again in a moment.</p>
          </div>
        )}
        {status === 'ready' && share && (
          <article className="bg-white rounded-2xl border theme-border shadow-sm p-6 sm:p-8 print:rounded-none print:border-0 print:shadow-none print:p-0">
            <header className="mb-6 pb-4 border-b theme-border print:hidden">
              <p className="text-xs font-black uppercase tracking-wider text-orange-600">{TOOL_LABEL[share.tool] || 'Teacher resource'}</p>
              <h1 className="text-2xl font-black text-slate-800 mt-1">{share.title}</h1>
              {share.tool === 'mark_schedule' && (
                <p className="text-xs text-slate-500 mt-2">Pupil names are hidden on shared links. Each pupil is shown by their row number.</p>
              )}
            </header>
            {/* Stripped again here so links made before names were taken out
                of the stored copy stop showing them too (sharePrivacy.js). */}
            <RenderPlanByTool tool={share.tool} plan={withoutPupilNames(share.tool, share.plan)} savedAt={share.createdAt} />
            <footer className="mt-8 pt-4 border-t theme-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400 print:hidden">
              <span>
                Made with the <Link to="/" className="font-bold text-orange-600 hover:underline">ZedExams Teacher Suite</Link>.
              </span>
              {/* WhatsApp forward — lets a teacher who received this share
                  link push it onward to a colleague with one tap. The link
                  itself stays the same (signed token, no auth needed). */}
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${share.title || 'Teacher resource'} — ${siteOrigin()}/share/${token}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-green-500 hover:bg-green-600 px-3 py-1.5 text-xs font-bold text-white transition-colors"
              >
                <span aria-hidden="true">💬</span> Forward on WhatsApp
              </a>
            </footer>
          </article>
        )}
      </main>
    </div>
  )
}

function RenderPlanByTool({ tool, plan, savedAt }) {
  if (!plan) return <p className="text-sm text-slate-500 italic">Empty plan.</p>
  switch (tool) {
    case 'lesson_plan':       return <LessonPlanView plan={plan} />
    case 'worksheet':         return <WorksheetView worksheet={plan} showAnswers={false} />
    case 'flashcards':        return <FlashcardsView flashcards={plan} />
    case 'scheme_of_work':    return <SchemeOfWorkView scheme={plan} />
    case 'weekly_forecast':   return <WeeklyForecastView forecast={plan} />
    case 'record_of_work':    return <RecordOfWorkView record={plan} />
    case 'rubric':            return <RubricView rubric={plan} />
    case 'notes':             return <NotesView notes={plan} />
    case 'homework':          return <HomeworkView hw={plan} showAnswers={false} />
    case 'lesson_activities': return <LessonActivitiesView activities={plan} showAnswers={false} />
    // showAnswers defaults to true in SbaTaskView — must be explicit to avoid
    // publishing the marking guide on an unauthenticated public page.
    case 'sba_task':          return <SbaTaskView task={plan} showAnswers={false} />
    case 'sba_plan':          return <SbaPlanView plan={plan} />
    case 'mark_schedule':     return <MarkScheduleView schedule={plan} />
    // Links made before Share was taken off class marks.
    case 'sba_mark_sheet':
      return (
        <div className="py-12 text-center text-slate-500">
          <p className="text-sm font-medium text-slate-700 mb-1">Class marks are not shown on a link</p>
          <p className="text-sm">Ask the teacher for a printed or downloaded copy.</p>
        </div>
      )
    case 'class_timetable':   return <ClassTimetableView timetable={plan} />
    case 'assessment':
    case 'exam_paper':        return <AssessmentPaperView assessment={paperWithHeader(plan, { savedAt })} tool={tool} showAnswers={false} />
    default:
      return (
        <div className="py-12 text-center text-slate-500">
          <p className="text-sm font-medium text-slate-700 mb-1">Preview not available</p>
          <p className="text-sm">This document type can&rsquo;t be previewed on a share link yet &mdash; ask the teacher for an exported copy.</p>
        </div>
      )
  }
}
