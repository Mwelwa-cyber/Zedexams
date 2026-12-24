import { useMemo } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { resolveTeacherPlan } from '../../../engines/payment-engine/teacherPlans'
import { isRouteLocked, isStudioLocked } from '../lib/planLocks'

/**
 * Which tools need a paid plan for the signed-in teacher, for the "Pro" tag on
 * a tool tile. Nothing is tagged until the profile is known (or on the
 * signed-out preview page).
 */
export default function usePlanLocks() {
  const { userProfile } = useAuth() || {}
  const plan = userProfile ? resolveTeacherPlan(userProfile) : null
  return useMemo(() => ({
    routeLocked: (to) => isRouteLocked(to, plan),
    studioLocked: (studio) => isStudioLocked(studio, plan),
  }), [plan])
}
