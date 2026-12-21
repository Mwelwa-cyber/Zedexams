/**
 * StudioGate — route-level gate for the teacher generator studios.
 *
 * Capability-based (dashboard redesign §12): a Free teacher opens any studio
 * whose tool has a Free allowance in the plan catalogue
 * (PLAN_LIMITS.free[tool] > 0 — lesson plans, worksheets, homework,
 * 2-week scheme previews), plus the Assessment Paper Studio, where papers
 * can be made by hand without AI; the generators enforce the preview shape
 * and the usage meter enforces the caps server-side. Studios still at 0
 * render <LockedStudio> (a read-only sample + upgrade CTA) in place of the
 * real studio, so the studio's own component never mounts. Pro/Max teachers
 * — and super-admins, who resolve to 'max' — get every studio unchanged.
 *
 * Gating at the route boundary (rather than inside each studio) keeps the
 * studios untouched and avoids conditional-hook pitfalls: the locked branch
 * simply renders a different element.
 */

import { lazy, Suspense } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { resolveTeacherPlan, PLAN_LIMITS } from '../../engines/payment-engine/teacherPlans'
import PageLoader from '../../shared/components/PageLoader'
import { UsageReminderBanner, StudioAllowanceLine } from '../../features/subscription'

const LockedStudio = lazy(() => import('./LockedStudio'))

/** Open to Free although their AI allowance is 0: the studio is useful
 *  without AI, and its AI buttons carry their own lock. */
const OPEN_WITHOUT_AI = new Set(['assessment'])

/** Route slugs ('exam-paper') → plan-catalogue keys ('exam_paper'). Tools
 *  absent from the catalogue (client-side utilities gated as Pro features:
 *  weekly_forecast, record_of_work, mark_schedule, class_timetable,
 *  sba_tracker, sba_planner) resolve to 0 and stay locked for Free. */
export function freeAllowanceFor(tool) {
  const key = String(tool || '').replace(/-/g, '_')
  return PLAN_LIMITS.free[key] ?? 0
}

function isOpenOnFree(tool) {
  return freeAllowanceFor(tool) > 0 || OPEN_WITHOUT_AI.has(tool)
}

export default function StudioGate({ tool, children }) {
  const { userProfile } = useAuth()

  if (resolveTeacherPlan(userProfile) === 'free' && !isOpenOnFree(tool)) {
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
          daily cap and this studio's monthly allowance, so a limit is seen
          before it stops a generation. */}
      <StudioAllowanceLine tool={tool} className="mt-3 px-1 sm:px-2" />
      <UsageReminderBanner tool={tool} className="mt-3 px-1 sm:px-2" />
      {children}
    </>
  )
}
