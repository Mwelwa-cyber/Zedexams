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
// Admins (isAdmin from useAuth) can always download.

import { resolveTeacherPlan } from './teacherPlans'
import { paywall } from './paywall'

export const DOWNLOAD_PLANS = Object.freeze(['trial', 'pro', 'max'])

export function canDownloadTeacherFiles({ userProfile, isAdmin = false, now = new Date() } = {}) {
  if (isAdmin) return true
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
  if (canDownloadTeacherFiles({ userProfile, isAdmin })) return true
  paywall.show('download-locked', { feature: 'Downloads', tool, format })
  return false
}

/**
 * The Zed AI question writer in the Assessment Studio is for the same plans
 * (operator decision, 2026-12-21): a Free teacher, or one whose plan ended,
 * can still type questions and preview the paper, but Zed's button opens the
 * 'ai-locked' upgrade pop-up. The server refuses too
 * (functions/teacherTools/usageMeter.js assertPaidTeacherPlan).
 *
 * `allowCredit` lets a purchased top-up credit through. Set it only for the
 * paper maker, the one tool here whose server call spends the credit.
 */
export function requirePaidTeacherAi({ userProfile, isAdmin = false, tool = 'assessment', allowCredit = false } = {}) {
  if (canDownloadTeacherFiles({ userProfile, isAdmin })) return true
  if (allowCredit && Number(userProfile?.generationCredits || 0) > 0) return true
  paywall.show('ai-locked', { feature: 'Zed AI questions', tool })
  return false
}
