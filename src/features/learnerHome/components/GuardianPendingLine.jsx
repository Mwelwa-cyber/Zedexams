// One slim line for Home while the learner's grown-up has not answered yet.
// It only points: Settings > Guardian holds the banner that sends the message
// again (GuardianConsentBanner), so the approval logic stays in one place.
// Draws nothing for approved, adult, declined, older accounts nobody has been
// asked about, non-learners, or before the profile has loaded.

import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { CONSENT_STATUS, resolveLearnerAccess } from '../../../utils/guardianConsent'
import './guardianPendingLine.css'

export default function GuardianPendingLine() {
  const { userProfile } = useAuth()
  if (!userProfile) return null
  const { status } = resolveLearnerAccess(userProfile)
  if (status !== CONSENT_STATUS.PENDING && status !== CONSENT_STATUS.EXPIRED) return null

  // A learner who skipped the question at sign-up is pending with nobody asked.
  const asked = String(userProfile.guardian?.contact || '').trim()

  return (
    <Link to="/settings/guardian" className="lhx-gpl">
      <span aria-hidden="true">🛡️</span>
      <span className="lhx-gpl-txt">
        {asked ? 'Waiting for your grown-up to say yes' : 'Ask your grown-up to say yes'}
      </span>
      <span className="lhx-gpl-go">{asked ? 'Ask again' : 'Ask now'} <span aria-hidden="true">›</span></span>
    </Link>
  )
}
