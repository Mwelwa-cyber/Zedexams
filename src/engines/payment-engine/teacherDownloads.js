// Teacher Word and PDF downloads are a paid feature.
//
// Operator decision (2026-12-21): only a teacher on the free trial or on an
// active Pro or Max plan may download a studio's work as a Word, PDF or Excel
// file (print included, because the browser's print dialog is how most studios
// make their PDF). The same day the lock was widened to the Class Register,
// results analysis, attendance exports and the Table of Specifications: Free
// teachers can still make all of these, only the download is locked. A Free teacher, and a teacher whose plan or trial has ended, can
// still make, see and save their work; the download button opens the upgrade
// pop-up instead.
//
// The plan comes from resolveTeacherPlan, which reads teacherPlan together
// with its expiry (teacherPlanExpiresAt / teacherTrialEndsAt), the same rule
// the server's usage meter uses. It deliberately does NOT use the library's
// getLibraryAccessLevel, whose subscription flags are never cleared when a
// plan ends.
//
// The Free starter (2026-12-27) has no end date, so it opens downloads only for
// the kinds of paper it can make (STARTER_PAPERS), the same rule as the
// server's assertCanDownloadTeacherFiles. The register, mark schedules and the
// rest need Pro.
//
// A gifted paper (./teacherGifts.js) opens downloads of its own kind for a week
// after it is made, on any plan.
//
// Admins (isAdmin from useAuth) can always download.

import { STARTER_PAPERS, isOnStarter, isStarterOffered, resolveTeacherPlan } from './teacherPlans'
import { giftDownloadsOpen, giftsLeft } from './teacherGifts'
import { paywall } from './paywall'

export const DOWNLOAD_PLANS = Object.freeze(['trial', 'pro', 'max'])

export function canDownloadTeacherFiles({ userProfile, isAdmin = false, tool = null, now = new Date() } = {}) {
  if (isAdmin) return true
  if (tool && giftDownloadsOpen(userProfile, tool, now)) return true
  if (isOnStarter(userProfile, now)) return Object.prototype.hasOwnProperty.call(STARTER_PAPERS, String(tool))
  return DOWNLOAD_PLANS.includes(resolveTeacherPlan(userProfile, now))
}

/**
 * Call at the top of a Word / PDF / print handler:
 *
 *   if (!requireTeacherDownload({ userProfile, isAdmin, tool: 'worksheet' })) return
 *
 * Returns true when the teacher may download. Otherwise it opens the
 * 'download-locked' upgrade pop-up and returns false.
 */
export function requireTeacherDownload({ userProfile, isAdmin = false, tool = null, format = null } = {}) {
  if (canDownloadTeacherFiles({ userProfile, isAdmin, tool })) return true
  paywall.show('download-locked', { feature: 'Downloads', tool, format, starter: isOnStarter(userProfile) })
  return false
}

/**
 * The Zed AI question writer in the Assessment Studio is for the same plans
 * (operator decision, 2026-12-21): a Free teacher, or one whose plan ended,
 * can still type questions and preview the paper, but Zed's button opens the
 * 'ai-locked' upgrade pop-up. The server refuses too
 * (functions/teacherTools/usageMeter.js assertPaidTeacherPlan).
 *
 * `allowCredit` lets a purchased top-up credit or a gifted paper through. Set it only for the
 * paper maker, the one tool here whose server call spends them.
 *
 * On the Free starter the paper maker opens too, because the server counts its
 * paper; the tools with no count (Zed's question writer, Capture class list)
 * need Pro.
 */
export function requirePaidTeacherAi({ userProfile, isAdmin = false, tool = 'assessment', allowCredit = false } = {}) {
  if (isOnStarter(userProfile) && !isAdmin) {
    if (allowCredit) return true
  } else if (canDownloadTeacherFiles({ userProfile, isAdmin })) return true
  if (allowCredit && Number(userProfile?.generationCredits || 0) > 0) return true
  if (allowCredit && giftsLeft(userProfile, tool) > 0) return true
  paywall.show('ai-locked', {
    feature: 'Zed AI questions',
    tool,
    // The paper maker is in the Free starter; the uncounted tools are not.
    starterOffered: allowCredit && isStarterOffered(userProfile),
  })
  return false
}
