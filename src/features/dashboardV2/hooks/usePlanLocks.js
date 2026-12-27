import { useMemo } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { isRouteLocked, isStudioLocked } from '../lib/planLocks'

/**
 * Which tools need a paid plan for the signed-in teacher, for the "Pro" tag on
 * a tool tile. Nothing is tagged until the profile is known (or on the
 * signed-out preview page).
 */
export default function usePlanLocks() {
  const { userProfile } = useAuth() || {}
  return useMemo(() => ({
    routeLocked: (to) => isRouteLocked(to, userProfile),
    studioLocked: (studio) => isStudioLocked(studio, userProfile),
  }), [userProfile])
}
