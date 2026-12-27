import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { isOnStarter, livePlanLabel, resolveTeacherPlan } from '../../../engines/payment-engine/teacherPlans'
import { capture } from '../../../utils/analytics'
import { accountCreatedMs, isNewAccount } from '../../../shared/utils/welcomeFirstWinCore'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { UsageReminderBanner, TeacherTrialOfferCard } from '../../subscription'
import StudioUnavailableNotice from '../components/StudioUnavailableNotice'
import { resolveGreeting } from '../lib/dashboardV2Core'
import useTeacherDashboardData from '../hooks/useTeacherDashboardData'
import DashboardView from '../components/DashboardView'
import PushPermissionPrompt from '../../../components/ui/PushPermissionPrompt'
import useIsMobile from '../../../shared/hooks/useIsMobile'

/**
 * The LIVE /teacher dashboard — Dashboard V2 wired to real data. Renders
 * inside TeacherLayout like every other teacher page; the sidebar, mobile
 * chrome and logout belong to the shell, not to this page.
 */
export default function TeacherDashboardLive() {
  const { userProfile, currentUser } = useAuth()
  const navigate = useNavigate()
  const data = useTeacherDashboardData()
  const isMobile = useIsMobile()
  // Display-only plan badge for the mobile hero ('Free' | 'Pro' | 'Max') —
  // resolved from the SAME authoritative teacher-plan entitlement that
  // StudioGate and useTeacherUsage gate on (users.teacherPlan via
  // resolveTeacherPlan), not the learner-oriented subscriptionPlan. Otherwise
  // a teacher on Pro/Max studio quotas could see "Free Plan" here. Purely
  // presentational — it gates nothing.
  const teacherPlan = resolveTeacherPlan(userProfile)
  const planLabel = `${livePlanLabel(userProfile)}${isOnStarter(userProfile) ? '' : ' Plan'}`

  useEffect(() => {
    capture('teacher_dashboard_viewed', { version: 'v2' })
  }, [])

  // Greeting follows the local clock; re-checked each minute so a dashboard
  // left open across noon/18:00 updates itself.
  const [hour, setHour] = useState(() => new Date().getHours())
  useEffect(() => {
    const t = setInterval(() => setHour(new Date().getHours()), 60_000)
    return () => clearInterval(t)
  }, [])

  const greeting = resolveGreeting({ hour, firstName: data.teacher.firstName })

  // A NEW account meets the first-lesson-plan welcome card before the tour.
  const createdAtMs = accountCreatedMs({ profile: userProfile, user: currentUser })
  const welcome = useMemo(
    () => ({
      firstName: data.teacher.firstName,
      newAccount: isNewAccount({ createdAtMs, nowMs: Date.now() }),
    }),
    [data.teacher.firstName, createdAtMs],
  )

  const handleContinue = () => {
    navigate(data.lastOpened ? data.lastOpened.to : '/teacher/lesson-plans/new')
  }

  return (
    <>
      <SeoHelmet
        title="Teacher Dashboard | ZedExams"
        description="Plan lessons, build tests and track your teaching week."
        noIndex
      />
      <DashboardView
        termChip={data.termChip}
        hero={{ ...data.hero, plan: { tier: teacherPlan, label: planLabel } }}
        greeting={greeting}
        today={data.today}
        needsProfile={data.needsProfile}
        lastOpened={data.lastOpened}
        onContinue={handleContinue}
        recommendations={data.recommendations}
        banner={(
          <>
            {/* Why a studio the teacher just tried to open sent them here. */}
            <StudioUnavailableNotice />
            {/* The Free starter's offer (or, once started, what is
                left of it) — dismissible here; still reachable from
                My Subscription even after "Maybe Later". Held back until the
                teacher has told us their classes: one ask at a time. */}
            {data.needsProfile === false ? (
              <TeacherTrialOfferCard className="mb-4" compact={isMobile} />
            ) : null}
            <UsageReminderBanner />
            {/* Once per device: the only place a teacher is asked to allow
                notifications without going into Settings. It used to sit on
                the classic dashboard alone, which most teachers never open. */}
            <div className="mb-4 empty:hidden">
              <PushPermissionPrompt variant="teacher" />
            </div>
          </>
        )}
        documents={data.documents}
        savedCounts={data.savedCounts}
        launcherWarnings={data.launcherWarnings}
        checklist={data.checklist}
        checklistTitle={data.checklistTitle}
        holiday={data.holiday}
        checklistError={data.checklistError}
        libraryError={data.libraryError}
        feed={data.feed}
        activity={data.activity}
        loading={data.loading}
        onRetryFeed={data.reload}
        welcome={welcome}
      />
    </>
  )
}
