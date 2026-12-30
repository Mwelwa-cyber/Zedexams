/**
 * LockedStudio — what a teacher on the Free plan or the Free starter sees in
 * place of a closed studio (opensStudio in the plan catalogue decides, through
 * <StudioGate>; Pro/Max get the real studio). It shows the studio header, a clear
 * "upgrade to unlock" banner, and a read-only SAMPLE of what the studio
 * produces — rendered with the studio's own View component so the preview
 * matches a real generation. The sample is non-interactive (pointer-events
 * off, aria-hidden) and carries a corner "SAMPLE" ribbon; the only actions are
 * the upgrade CTAs, which open the standard Pro/Max paywall.
 */

import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import SeoHelmet from '../../shared/components/SeoHelmet'
import StudioPageHeader from '../../shared/components/StudioPageHeader'
import { useAuth } from '../../contexts/AuthContext'
import { paywall } from '../../engines/payment-engine/paywall'
import { STARTER_NAME, isOnStarter, resolveTeacherPlan } from '../../engines/payment-engine/teacherPlans'
import { FREE_TEACHER_TOOLS, lowerFirst } from '../../engines/payment-engine/featureWords'
import { getStudioSample } from '../../data/studioSamples'

import { WorksheetView } from '../../features/worksheet'
import { FlashcardsView } from '../../features/flashcards'
import { SchemeOfWorkView } from '../../features/schemeOfWork'
import { WeeklyForecastView } from '../../features/weeklyForecast'
import { RecordOfWorkView } from '../../features/recordOfWork'
import { MarkScheduleView } from '../../features/markSchedule'
import { NotesView } from '../../features/teacherNotes'
import { RubricView } from '../../features/rubric'
import { SbaTaskView, SbaTrackerView, SbaPlanView } from '../../features/sba'
import { ClassTimetableView } from '../../features/classTimetable'
import { TestPaperOfficial } from '../../features/marketing'

/** Render the sample artifact with the studio's own read-only view. */
function SampleArtifact({ render, artifact }) {
  if (!artifact) return null
  switch (render) {
    case 'worksheet':       return <WorksheetView worksheet={artifact} showAnswers={false} />
    case 'flashcards':      return <FlashcardsView flashcards={artifact} />
    case 'scheme_of_work':  return <SchemeOfWorkView scheme={artifact} />
    case 'weekly_forecast': return <WeeklyForecastView forecast={artifact} />
    case 'record_of_work':  return <RecordOfWorkView record={artifact} />
    case 'mark_schedule':   return <MarkScheduleView schedule={artifact} mode="marks" />
    case 'notes':           return <NotesView notes={artifact} />
    case 'rubric':          return <RubricView rubric={artifact} />
    case 'homework':        return <HomeworkSample hw={artifact} />
    case 'sba_task':        return <SbaTaskView task={artifact} showAnswers />
    case 'sba_tracker':     return <SbaTrackerView sheet={artifact} />
    case 'sba_planner':     return <SbaPlanView plan={artifact} />
    case 'class_timetable': return <ClassTimetableView timetable={artifact} />
    case 'test_paper':      return <TestPaperOfficial paper={artifact.midterm || artifact} />
    default:                return null
  }
}

// Homework has no shared View (its renderer is private to HomeworkStudio), so
// the sample is drawn here from the same shape the studio produces.
function HomeworkSample({ hw }) {
  const h = hw.header || {}
  return (
    <article className="space-y-4">
      <div className="rounded-xl border theme-border p-4 bg-slate-50/50">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm theme-text">
          <div><span className="font-bold">Grade: </span>{h.grade}</div>
          <div><span className="font-bold">Subject: </span>{h.subject}</div>
          <div><span className="font-bold">Topic: </span>{h.topic}</div>
          {h.subtopic && <div><span className="font-bold">Sub-topic: </span>{h.subtopic}</div>}
        </div>
        {hw.instructions && <p className="mt-3 text-sm italic theme-text-secondary">{hw.instructions}</p>}
      </div>
      <ol className="list-decimal pl-5 space-y-3 text-sm theme-text">
        {(hw.questions || []).map((q) => (
          <li key={q.number}>
            <p>{q.prompt}</p>
            <div className="mt-1 pt-1 border-t theme-border">
              <p className="text-emerald-700"><span className="font-bold">Answer: </span>{q.answer}</p>
              {q.workingNotes && <p className="text-xs theme-text-secondary italic mt-0.5">{q.workingNotes}</p>}
            </div>
          </li>
        ))}
      </ol>
      {hw.parentNote && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
          <h4 className="font-bold text-sm text-sky-900 mb-1">Note for parent / guardian</h4>
          <p className="text-sm text-sky-800">{hw.parentNote}</p>
        </div>
      )}
      {hw.answerKey?.markingNotes && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <h4 className="font-bold text-sm text-emerald-900 mb-1">Marking guidance</h4>
          <p className="text-sm text-emerald-800">{hw.answerKey.markingNotes}</p>
        </div>
      )}
    </article>
  )
}

export default function LockedStudio({ tool }) {
  const { userProfile } = useAuth() || {}
  const starter = isOnStarter(userProfile)
  const plan = resolveTeacherPlan(userProfile)
  const sample = getStudioSample(tool)

  // Unknown tool — fall back to a bare upsell rather than crash.
  const eyebrow = sample?.eyebrow || 'Teacher Studio'
  const title = sample?.title || 'A Pro & Max studio'
  const subtitle = sample?.subtitle || 'Upgrade to unlock this studio.'
  const emoji = sample?.emoji || '🔒'
  const feature = sample?.feature || 'This studio'

  function upgrade() {
    paywall.show('feature-locked', { feature, tool, plan })
  }

  // A Free teacher only ever reaches this component by pressing a studio that's
  // reserved for Pro/Max (StudioGate routes them here). Surface the paywall
  // message immediately on arrival so it's unmissable that this studio needs a
  // paid plan — rather than relying on them noticing the sample/CTA. Fires once
  // per mount, so navigating to a different locked studio re-shows it. The
  // sample stays rendered behind the modal as context.
  useEffect(() => {
    paywall.show('feature-locked', { feature, tool, plan })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool])

  return (
    <div className="studio-page" data-puff-sample="">
      <SeoHelmet title={`${eyebrow} — Sample`} noIndex />
      <div className="w-full px-3 sm:px-4">
        <StudioPageHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle}
          emoji={emoji}
          rightSlot={
            <button
              type="button"
              onClick={upgrade}
              className="rounded-xl px-4 py-2 text-sm font-bold"
              style={{ background: 'var(--zt-accent)', color: 'var(--zt-on-accent)' }}
            >
              🔓 Unlock
            </button>
          }
        />

        {/* Upgrade banner */}
        <div
          className="rounded-2xl p-5 mb-6"
          style={{ background: 'linear-gradient(135deg,#0e2a32 0%,#143a44 100%)', color: '#fff', boxShadow: '0 10px 30px rgba(14,42,50,.25)' }}
        >
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-full" style={{ background: 'var(--zt-accent)', color: 'var(--zt-on-accent)' }}>
              🔒 Pro &amp; Max
            </span>
            <span className="text-xs" style={{ color: '#a9c4c9' }}>{starter ? STARTER_NAME : 'Free plan'} · sample only</span>
          </div>
          <h3 className="font-display font-black" style={{ fontSize: 20, margin: '0 0 4px' }}>
            A sample from the {eyebrow}
          </h3>
          <p className="text-sm" style={{ color: '#cfe0e3', margin: 0, maxWidth: 580 }}>
            {lowerFirst(feature) === 'this studio' ? 'This studio is' : 'Making your own is'} part of the{' '}
            <strong>Pro</strong> and <strong>Max</strong> plans.
          </p>
          <div className="mt-3 text-sm" style={{ color: '#cfe0e3' }}>
            <p className="m-0 font-bold">{starter ? 'You can always use:' : 'On the Free plan you can use:'}</p>
            <ul className="m-0 mt-1 list-none p-0">
              {FREE_TEACHER_TOOLS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="inline-flex min-h-[40px] items-center font-bold underline underline-offset-2"
                    style={{ color: '#fff' }}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={upgrade}
            className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"
            style={{ background: 'var(--zt-accent)', color: 'var(--zt-on-accent)' }}
          >
            See plans &amp; unlock →
          </button>
        </div>

        {/* Read-only sample */}
        <section className="studio-card p-5 relative overflow-hidden">
          {/* corner ribbon */}
          <div
            aria-hidden="true"
            className="absolute z-10 text-[11px] font-black uppercase tracking-wider"
            style={{
              top: 18, right: -34, transform: 'rotate(45deg)', width: 150, textAlign: 'center',
              background: 'var(--zt-accent)', color: 'var(--zt-on-accent)', padding: '4px 0', boxShadow: '0 2px 8px rgba(0,0,0,.2)',
            }}
          >
            Sample
          </div>

          <div className="mb-4">
            <h2 className="studio-display" style={{ fontSize: 20, margin: '0 0 2px' }}>
              Example
            </h2>
            <p className="text-xs" style={{ color: 'var(--zt-text-muted)' }}>
              Yours would use your own grade, subject and topic.
            </p>
          </div>

          {/* The sample itself is inert: no clicks, no selection, hidden from AT. */}
          <div className="select-none pointer-events-none" aria-hidden="true">
            <SampleArtifact render={sample?.render} artifact={sample?.artifact} />
          </div>
        </section>

        <div className="text-center mt-6">
          <button
            type="button"
            onClick={upgrade}
            className="rounded-xl px-6 py-3 text-sm font-bold"
            style={{ background: '#0e2a32', color: '#fff' }}
          >
            Unlock {lowerFirst(feature)} with Pro or Max →
          </button>
        </div>
      </div>
    </div>
  )
}
