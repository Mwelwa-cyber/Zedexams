/**
 * StudioGate — route-level gate for the teacher generator studios.
 *
 * Capability-based (dashboard redesign §12): opensStudio in the plan catalogue
 * decides. Pro and Max teachers (and super-admins, who resolve to 'max') get
 * every studio unchanged. On the Free plan and the Free starter the studios
 * that hold a teacher's own work open (ALWAYS_OPEN_STUDIOS: lesson plans,
 * schemes, worksheets, homework, and test papers, which can be written by
 * hand); making something new there with AI carries its own lock on the button,
 * and the usage meter enforces it server-side. The other studios render
 * <LockedStudio> (a read-only sample + upgrade CTA) in place of the real one,
 * so the studio's own component never mounts.
 *
 * Gating at the route boundary (rather than inside each studio) keeps the
 * studios untouched and avoids conditional-hook pitfalls: the locked branch
 * simply renders a different element.
 */

import { lazy, Suspense } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { opensStudio } from '../../engines/payment-engine/teacherPlans'
import PageLoader from '../../shared/components/PageLoader'
import { UsageReminderBanner, StudioAllowanceLine } from '../../features/subscription'

const LockedStudio = lazy(() => import('./LockedStudio'))

export default function StudioGate({ tool, children }) {
  const { userProfile } = useAuth()

  if (!opensStudio(tool, userProfile)) {
    return (
      <Suspense fallback={<PageLoader />}>
        <LockedStudio tool={tool} />
      </Suspense>
    )
  }
  return (
    <>
      {/* Soft usage reminder (~80% of this studio's allowance) — a slim
          dismissible strip, so a paying teacher approaching a cap is warned
          BEFORE the contextual paywall interrupts a generation. */}
      {/* Always-on line with the plan, today's generations against the
          daily cap and this studio's monthly allowance (on the Free starter,
          the papers left), so a limit is seen before it stops a generation. */}
      <StudioAllowanceLine tool={tool} className="mt-3 px-1 sm:px-2" />
      <UsageReminderBanner tool={tool} className="mt-3 px-1 sm:px-2" />
      {children}
    </>
  )
}
