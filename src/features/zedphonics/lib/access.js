/**
 * Who may open what (the owner, 2026-12-27). The alphabet is free for everyone
 * with an account, and so are a teacher's guide, sound cards, phonics notes and a
 * look at the worksheets. Everything else is for people who pay, by the rules the
 * rest of the site has: a learner with full access (their free trial counts), a
 * teacher whose plan opens downloads (Pro or Max; the Free starter does not count).
 */
import { paywall } from '../../../engines/payment-engine/paywall'
import { hasPremiumAccess } from '../../../engines/payment-engine/subscriptionConfig'
import { canDownloadTeacherFiles } from '../../../engines/payment-engine/teacherDownloads'

/** `account` is what useAuth() gives. */
export const mayOpenAll = ({ userProfile, isAdmin } = {}) => Boolean(isAdmin) || (
  userProfile?.role === 'teacher' ? canDownloadTeacherFiles({ userProfile, tool: 'zedphonics' }) : hasPremiumAccess(userProfile)
)

/** A teacher tapped a part that is locked: the site's own upgrade pop-up. */
export const askTeacherToPay = () => paywall.show('feature-locked', { feature: 'all of Zedphonics', tool: 'zedphonics' })
