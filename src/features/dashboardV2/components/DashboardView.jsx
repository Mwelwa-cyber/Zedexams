import { useCallback, useEffect, useRef, useState } from 'react'
import TopHeader from './TopHeader'
import GreetingHero from './GreetingHero'
import QuickCreateCard from './QuickCreateCard'
import AiRecommendationsCard from './AiRecommendationsCard'
import ClassesPromptCard from './ClassesPromptCard'
import RecentDocumentsCard from './RecentDocumentsCard'
import TeacherWorkspaceSection from './TeacherWorkspaceSection'
import { ChecklistCard, FeedStatusCard, RecentActivityCard } from './InsightCards'
import TodayCard from './TodayCard'
import { usePuffAvailable } from '../../puffGuide'
import OnboardingTour from './OnboardingTour'
import { Toast } from './PreviewChrome'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import MobileDashboardContent from './MobileDashboardView'
import '../../../shared/styles/dashboardV2.css'

/**
 * Teacher Dashboard V2 page CONTENT — shared by the live /teacher dashboard
 * (real data) and /teacher/dashboard-preview (mock data). Everything
 * rendered comes from props.
 *
 * This used to be the dashboard's own shell: it mounted its own Sidebar, its
 * own mobile header/drawer/dock and its own logout dialog, which is what made
 * the teacher area two shells wearing the same components. All of that now
 * comes from TeacherLayout, and this renders only the page.
 *
 * renderExtras({ showToast }) lets the preview page mount its banner +
 * control panel with access to the same toast.
 *
 * welcome ({ firstName, newAccount }) is handed to OnboardingTour, which
 * greets a NEW account with the first-lesson-plan card before the tour. Where
 * Puff guides teachers (features/puffGuide, in the shell) it does both.
 */
export default function DashboardView({
  termChip,
  hero = null,
  greeting,
  today = [],
  needsProfile = null,
  lastOpened,
  ctaState = 'default',
  onContinue,
  recommendations,
  documents,
  savedCounts,
  launcherWarnings = [],
  checklist,
  checklistTitle,
  holiday = false,
  checklistError = false,
  libraryError = false,
  feed,
  activity,
  loading = false,
  onRetryFeed,
  banner = null,
  welcome = null,
  renderExtras,
}) {
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const workspaceRef = useRef(null)
  const [allToolsOpen, setAllToolsOpen] = useState(false)

  // Quick Create's "View all teacher tools" expands the workspace's extra
  // tools and brings the section into view — the tools live on this page,
  // not behind a route.
  const viewAllTools = useCallback(() => {
    setAllToolsOpen(true)
    workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const showToast = useCallback((kind, message) => {
    clearTimeout(toastTimer.current)
    setToast({ kind, message })
    toastTimer.current = setTimeout(() => setToast(null), 3200)
  }, [])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const puffAvailable = usePuffAvailable()
  const isMobile = useIsMobile()

  // Below 768px the dashboard swaps to a dedicated mobile information
  // architecture — hero, compact checklist, app-style tool tiles — rather
  // than the desktop cards squeezed down. This is a CONTENT decision; the
  // navigation around it is TeacherLayout's either way, which is why the
  // swap no longer drags a second header and dock along with it.
  if (isMobile) {
    return (
      <>
        <MobileDashboardContent
          greeting={greeting}
          hero={hero}
          today={today}
          lastOpened={lastOpened}
          needsProfile={needsProfile}
          recommendations={recommendations}
          savedCounts={savedCounts}
          launcherWarnings={launcherWarnings}
          checklist={checklist}
          checklistTitle={checklistTitle}
          holiday={holiday}
          checklistError={checklistError}
          libraryError={libraryError}
          loadErrors={(feed || []).filter((item) => item.retry)}
          onRetryFeed={() => onRetryFeed?.({ showToast })}
          loading={loading}
          banner={banner}
        />
        <Toast toast={toast} />
        {puffAvailable ? null : <OnboardingTour isMobile loading={loading} welcome={welcome} />}
        {renderExtras ? renderExtras({ showToast }) : null}
      </>
    )
  }

  return (
    <>
      <div className="tdv2-main">
        <TopHeader termChip={termChip} />
        <main className="tdv2-content">
          {banner}
          <GreetingHero
            greeting={greeting}
            lastOpened={lastOpened}
            loading={loading}
            ctaState={ctaState}
            onContinue={onContinue}
          />

          <TodayCard lessons={today} />

          <div className="tdv2-row-1">
            <QuickCreateCard onViewAllTools={viewAllTools} />
            {needsProfile ? <ClassesPromptCard /> : (
              <AiRecommendationsCard
                recommendations={recommendations}
                loading={loading}
                unavailable={libraryError}
              />
            )}
          </div>

          <RecentDocumentsCard documents={documents} loading={loading} />

          <div ref={workspaceRef}>
            <TeacherWorkspaceSection
              savedCounts={savedCounts}
              warnings={launcherWarnings}
              loading={loading}
              allToolsOpen={allToolsOpen}
              onToggleAllTools={setAllToolsOpen}
            />
          </div>

          <div className="tdv2-row-3">
            <ChecklistCard items={checklist} title={checklistTitle} holiday={holiday} loading={loading} unavailable={checklistError} />
            <FeedStatusCard items={feed} loading={loading} onRetry={() => onRetryFeed?.({ showToast })} />
            <RecentActivityCard items={activity} loading={loading} />
          </div>
        </main>
      </div>

      <Toast toast={toast} />
      {puffAvailable ? null : <OnboardingTour loading={loading} welcome={welcome} />}
      {renderExtras ? renderExtras({ showToast }) : null}
    </>
  )
}
