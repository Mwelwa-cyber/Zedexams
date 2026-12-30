/**
 * LearnerHomePage — the Z-Study Home (2026-12, from the owner's Z-Study
 * mockup). Z-Study is the learner's study corner, and Home is where it lives:
 *
 *   1. the greeting strip — greeting, Grade · Term chip, exam countdown chip,
 *      and three numbers: today's plan, the study streak, days this week
 *   2. Continue learning — the big orange card: what to do now
 *   3. Today's plan (three rows picked for this learner, each saying why,
 *      that tick from recorded study) beside the Study tools
 *   4. Today's Quiz
 *   5. My subjects — tiles on a computer, a swipe row on a phone
 *   6. Zedphonics, last: it is for younger children
 *
 * A new account that put its first quiz off, or left it half done, finds Today's
 * Quiz at the top until it is finished.
 *
 * Between terms a Holiday revision list sits above My subjects, a new account
 * gets WelcomeFirstWin once, and a learner who has never had the free trial is
 * offered it under Continue, never above it.
 *
 * Today's Quiz is not in the mockup. It stays, below the plan, because it is
 * the daily habit the leaderboard is built on and the mockup gives it no
 * other home; the owner decides whether it goes.
 *
 * One view-model hook still feeds every card; sections own their
 * empty/loading states.
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerHeader from '../components/LearnerHeader'
import { ErrorState } from '../components/LearnerPrimitives'
import SavedCopyNote from '../../../shared/components/SavedCopyNote'
import useLearnerDashboard from '../hooks/useLearnerDashboard'
import ContinueLearningCard from '../sections/ContinueLearningCard'
import TodaysQuizCard from '../sections/TodaysQuizCard'
import HolidayRevisionCard from '../sections/HolidayRevisionCard'
import { LearnerTrialOffer } from '../components/LearnerTrialCard'
import WelcomeFirstWin from '../components/WelcomeFirstWin'
import StreakSaveNote from '../components/StreakSaveNote'
import GuardianPendingLine from '../components/GuardianPendingLine'
import { MySubjectsSection } from '../sections/HomeSections'
import ZStudyGreeting from '../sections/ZStudyGreeting'
import { TodayPlanCard, StudyTools } from '../sections/ZStudySections'
import { buildTodayPlan, planNote, planProgress, overallPercent } from '../lib/zStudyHomeCore'
import { capture } from '../../../utils/analytics'
import { isNativePlatform } from '../../../utils/runtime'
import { useAuth } from '../../../contexts/AuthContext'
import { getGradeSubjects } from '../../../config/curriculum'
import useTimetableToday from '../hooks/useTimetableToday'
import { formatTime } from '../../studyTimetable'
import { ZedphonicsCard } from '../../zedphonics'
import { setFirstTopic } from '../../blopWelcome'
import useStudyWidgetSync from '../hooks/useStudyWidgetSync'
import useQuizWidgetKey from '../hooks/useQuizWidgetKey'
import { FIRST_QUIZ, readFirstQuiz } from '../../../shared/utils/firstQuiz'
import { accountCreatedMs, isNewAccount } from '../../../shared/utils/welcomeFirstWinCore'
import '../zStudyHome.css'

// The Android app only: asks once, after two days of study, about reminders.
const AskAlertsSheet = lazy(() => import('../components/AskAlertsSheet'))

export default function LearnerHomePage() {
  // Home opens from the copy on this phone while the network is still answering.
  const { loading, error, data, timetables, refresh, saved } = useLearnerDashboard({ savedFirst: true })

  useEffect(() => { capture('learner_dashboard_viewed') }, [])

  const activeTerm = data?.activeTerm?.term ?? null
  // My subjects counts the term about to open during the holiday; every
  // other card keeps the closed term (useLearnerDashboard).
  const subjectsTerm = data?.subjectsTerm ?? activeTerm

  // Today's slots from My timetable: one read of the learner's own document.
  const { currentUser, userProfile } = useAuth()
  const { slots: timetableSlots, timetable, now: clockNow } = useTimetableToday(currentUser?.uid || null)
  // The plan is picked for this learner: their unfinished note, weakest and
  // strongest topics, the timetable slot on now or next, and the time of day.
  const planSlots = useMemo(
    () => (timetableSlots || []).map((s) => ({ subject: s.subject, when: s.when, startLabel: formatTime(s.start) })),
    [timetableSlots],
  )
  const plan = useMemo(() => buildTodayPlan({
    resume: data?.learningResume ?? null,
    startHere: data?.startHere ?? null,
    weakTopic: data?.planWeakTopic ?? null,
    strongTopic: data?.planStrongTopic ?? null,
    slots: planSlots,
    done: data?.studyToday ?? {},
    now: clockNow,
  }), [data?.learningResume, data?.startHere, data?.planWeakTopic, data?.planStrongTopic, planSlots, data?.studyToday, clockNow])
  // The note the Continue card shows, so the plan does not name it a second time.
  const continueTo = (!data?.learningResume && !data?.startHere) || !plan
    ? null
    : plan.find((r) => r.key === 'note')?.to ?? null
  // Where Blop's look around ends: the topic the big card opens.
  const firstTopicId = data?.startHere?.id ?? null
  useEffect(() => { setFirstTopic(firstTopicId ? `/notes/${firstTopicId}` : null) }, [firstTopicId])
  const [planOpen, setPlanOpen] = useState(false)
  const openPlan = useCallback(() => {
    setPlanOpen(true)
    const title = document.getElementById('zs-plan-title')
    if (!title) return
    title.focus({ preventScroll: true })
    let still = false
    try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* no preference known */ }
    title.closest('section')?.scrollIntoView?.({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  }, [])
  const note = useMemo(() => planNote(plan, clockNow), [plan, clockNow])
  const overall = useMemo(() => overallPercent(data?.subjects), [data?.subjects])
  const grade = userProfile?.grade ? Number(userProfile.grade) : null
  const subjectLabel = useMemo(() => {
    const subjects = grade ? getGradeSubjects(grade) : []
    return (id) => subjects.find((s) => s.id === id)?.label || id
  }, [grade])
  // The Android home screen widget gets a fresh copy of these numbers
  // (a no-op on the web), never the saved copy, which may be a day old.
  // The "Question of the day" widget's key, once the learner has placed it.
  useQuizWidgetKey(currentUser?.uid || null)
  useStudyWidgetSync({
    uid: currentUser?.uid || null,
    ready: !loading && !error && Boolean(data) && data.streak != null && !saved,
    streak: data?.streak ?? 0,
    weekDays: data?.studyDaysThisWeek ?? 0,
    plan,
    timetables,
    grade,
    timetable,
    subjectLabel,
  })

  // A first quiz still waiting goes to the top. Only while the account is new:
  // the record is this phone's, and the quiz may have been finished on another.
  const [firstQuizWaits] = useState(() => readFirstQuiz(currentUser?.uid) === FIRST_QUIZ.WAITING
    && isNewAccount({ createdAtMs: accountCreatedMs({ profile: userProfile, user: currentUser }), nowMs: Date.now() }))

  return (
    <div className="zs-home">
      <SeoHelmet title="Home" path="/dashboard" noIndex />
      <LearnerHeader>
        <ZStudyGreeting
          activeTerm={activeTerm}
          calendar={data?.calendar ?? null}
          timetables={timetables}
          plan={data ? planProgress(plan) : null}
          streak={data?.streak ?? null}
          weekDays={data?.studyDaysThisWeek ?? null}
          loading={loading}
          onOpenPlan={openPlan}
        />
      </LearnerHeader>
      {/* Only while a guardian's approval is still being waited for. */}
      <GuardianPendingLine />
      {error ? (
        <div className="lhx-card">
          <ErrorState onRetry={refresh}>
            We couldn’t load your dashboard. Check your connection and try again.
          </ErrorState>
        </div>
      ) : (
        <>
          <SavedCopyNote state={saved} />
          {/* Only on the day a missed day can still be forgiven, and only from
              fresh numbers: the learner may have studied on another phone. */}
          <StreakSaveNote streak={data?.streak ?? 0} atRisk={Boolean(data?.streakAtRisk) && !saved} />
          {firstQuizWaits && <TodaysQuizCard />}
          <ContinueLearningCard
            resume={data?.learningResume}
            startHere={data?.startHere ?? null}
            activeTerm={activeTerm}
            loading={loading}
          />
          <LearnerTrialOffer />
          <div className="zs-row">
            <TodayPlanCard
              rows={plan} note={note} slots={timetableSlots} subjectLabel={subjectLabel} grade={grade} loading={loading}
              continueTo={continueTo} showAll={planOpen} onShowAll={setPlanOpen}
            />
            <StudyTools />
          </div>
          {/* Fetches its own state from the one daily-quiz read path — it is
              not part of the dashboard view-model, and it renders at every
              stage rather than waiting for the dashboard to finish. */}
          {!firstQuizWaits && <TodaysQuizCard />}
          {/* Between terms only: what to go back over from the term just closed. */}
          <HolidayRevisionCard plan={data?.holidayRevision ?? null} />
          <MySubjectsSection subjects={data?.subjects} activeTerm={subjectsTerm} openTerm={subjectsTerm !== activeTerm ? subjectsTerm : null} loading={loading} overall={overall} />
          <ZedphonicsCard />
          {/* Once, for a new account: one button to Today's Quiz. */}
          <WelcomeFirstWin />
        </>
      )}
      {isNativePlatform() && currentUser?.uid && (
        <Suspense fallback={null}>
          <AskAlertsSheet
            key={currentUser.uid}
            studiedTwoDays={Boolean(data?.studiedTwoDays)}
            fresh={!loading && !error && Boolean(data) && !saved}
            streakNote={Boolean(data?.streakAtRisk)}
          />
        </Suspense>
      )}
    </div>
  )
}
