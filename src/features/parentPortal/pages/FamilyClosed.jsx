/**
 * FamilyClosed — what anyone landing on /family/* sees now that the parent app
 * is retired.
 *
 * It renders a page rather than redirecting, and that is deliberate: a
 * signed-in parent account is sent to `/family` by `getRoleLandingPath`, and
 * `/` is resolved BY ROLE (RootRedirect), so a `<Navigate to="/">` here would
 * bounce `/family` → `/` → `/family` forever. A static page ends the chain.
 *
 * It is also never a dead end: it says how a parent pays and hears about
 * results now, support is one tap away, and a signed-in visitor's one button
 * signs them out and then goes home — a plain link home would return a
 * signed-in parent to this same page.
 */
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import SupportLinks from '../../../shared/components/SupportLinks'
import { isNativePlatform } from '../../../utils/runtime'
import { howToPay } from '../lib/parentAppView'

export default function FamilyClosed() {
  const { currentUser, logout } = useAuth()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)

  // Signed in: "/" would send a parent straight back here (RootRedirect resolves
  // it by role), so the way out is to sign out first and THEN go home.
  async function signOutAndGoHome() {
    try { await logout() } finally { navigate('/', { replace: true }) }
  }

  return (
    <div className="min-h-screen theme-bg flex items-center justify-center p-6">
      <SeoHelmet title="Parent area closed" noIndex />
      <div className="theme-card border theme-border rounded-3xl shadow-xl w-full max-w-md p-8 text-center">
        <h1 className="text-display-md theme-text mb-2">The parent area has closed</h1>
        <p className="theme-text-muted text-body-sm mb-2">
          Parents no longer need an account. Your child can send you their results on
          WhatsApp from My progress. {howToPay(isNativePlatform())}
        </p>
        <p className="theme-text-muted text-body-sm mb-3">
          If you have a question about your child&rsquo;s account, write to us and we will help.
        </p>
        <SupportLinks className="mb-6" />

        {currentUser ? (
          <>
            <Button as={Link} to="/for-guardians" variant="secondary" size="lg" fullWidth className="mb-3">
              My children and consent
            </Button>
            <Button variant="primary" size="lg" fullWidth onClick={() => setAsking(true)}>
              Sign out and go to ZedExams
            </Button>
            <ConfirmDialog
              open={asking}
              emphasis="cancel"
              title="Sign out of ZedExams?"
              message="You will need to sign in again to come back."
              cancelLabel="Stay signed in"
              confirmLabel="Sign out"
              onCancel={() => setAsking(false)}
              onConfirm={() => { setAsking(false); signOutAndGoHome() }}
            />
          </>
        ) : (
          <Button as={Link} to="/" size="lg" fullWidth>Go to ZedExams</Button>
        )}
      </div>
    </div>
  )
}
