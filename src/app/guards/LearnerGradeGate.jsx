/**
 * LearnerGradeGate — holds a learner whose grade has not opened yet.
 *
 * WHY IT LIVES INSIDE `LearnerOnlyRoute` RATHER THAN ON EACH ROUTE LINE.
 * `LearnerSetupGate` wraps `/dashboard` alone, which is enough for its job:
 * it redirects to a wizard, and a learner with no grade arrives at the landing
 * page first. This gate cannot borrow that placement, because "only Grade 7
 * should be using the learner app" has to hold for a deep link into /quizzes,
 * a bookmarked /notes and a push notification into /exams too — the door is
 * every learner route, not the front one. `LearnerOnlyRoute` already runs on
 * all of them and already renders exactly this shape of interstitial for the
 * wrong-role case, so composing here covers the surface without touching
 * thirty route lines (which the route-parsing guards read one line at a time).
 *
 * Three things it deliberately does NOT do:
 *
 *   1. IT DOES NOT TOUCH THE STORED GRADE. A rollout is not a reason to
 *      rewrite a child's profile. See `resolveLearnerGradeAccess`.
 *
 *   2. IT DOES NOT CATCH A LEARNER WITH NO GRADE. That is `LearnerSetupGate`'s
 *      case and it wants the wizard, not a "coming soon" screen that is both
 *      untrue and inescapable. `GRADE_ACCESS.UNKNOWN` passes through here.
 *
 *   3. IT NEVER WAITLISTS AN ADMIN. An admin reaches learner screens through
 *      `LearnerOnlyRoute` with no grade of their own — and because learner
 *      pages load by grade, that used to mean an empty Home. So an admin is
 *      asked which grade to PREVIEW (`AdminGradePreview.jsx`), may pick any
 *      catalogue grade whether or not it has opened, and gets a strip above
 *      the page saying so. Any other non-learner passes straight through.
 *
 * `/setup` passes through unconditionally: it is where the waitlist screen's
 * "Change my grade" button goes, and a gate that swallowed it would be the
 * dead end the screen exists to avoid.
 */
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { LEARNER_ACCOUNT_GRADES, LEARNER_GRADES } from '../../config/curriculum'
import {
  GRADE_ACCESS,
  GradeWaitlistScreen,
  resolveLearnerGradeAccess,
} from '../../features/learnerOnboarding'
import { AdminGradePicker, AdminPreviewBar, adminPreviewGrade } from './AdminGradePreview'

export default function LearnerGradeGate({ children }) {
  const { userProfile, isLearner, isAdmin } = useAuth()
  const location = useLocation()
  const [picking, setPicking] = useState(false)

  if (!isLearner && isAdmin) {
    const grade = adminPreviewGrade(userProfile)
    if (grade === null || picking) {
      return <AdminGradePicker current={grade} onDone={() => setPicking(false)} />
    }
    return (
      <>
        <AdminPreviewBar grade={grade} onChange={() => setPicking(true)} />
        {children}
      </>
    )
  }
  if (!isLearner) return children
  if (location.pathname.startsWith('/setup')) return children

  const access = resolveLearnerGradeAccess(userProfile, LEARNER_GRADES, LEARNER_ACCOUNT_GRADES)
  if (access !== GRADE_ACCESS.WAITLIST) return children

  return <GradeWaitlistScreen />
}
