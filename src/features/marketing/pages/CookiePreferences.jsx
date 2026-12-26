import { Link } from 'react-router-dom'
import LegalLayout from '../components/LegalLayout'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import AnalyticsConsentToggle from '../../../components/ui/AnalyticsConsentToggle'

/**
 * Public preferences page (audit D2 follow-up).
 *
 * The first-visit cookie banner promises "you can change this any time" —
 * but the only consent control used to live on /profile, which is behind
 * the auth wall. A signed-out visitor (exactly who the banner targets)
 * tapping that link hit the login screen instead of a way to change their
 * mind. This page gives everyone — signed in or not — a real, no-auth
 * path to the same toggle, plus links into the legal docs.
 *
 * Consent is stored in localStorage (utils/analyticsConsent), so the
 * AnalyticsConsentToggle works identically here and on /profile.
 */
export default function CookiePreferences() {
  return (
    <>
      <SeoHelmet
        title="Privacy preferences"
        description="Choose whether ZedExams may use PostHog on this device to see which lessons help."
        path="/preferences"
        noIndex
      />
      <LegalLayout title="Privacy preferences">
        <p className="leading-relaxed theme-text-muted">
          Choose whether we may use PostHog on this device. Your choice is
          saved in this browser and works straight away. You do not need an
          account, and you can change it any time.
        </p>

        <AnalyticsConsentToggle />

        <p className="leading-relaxed theme-text-muted">
          The same choice decides whether we keep a lasting visitor ID for our own
          page-view counter. Page views themselves are always counted, without one:
          the page, the kind of device and the site you came from, and for people who
          are not learners we may also save the country. Learner accounts get reduced analytics whatever is chosen here: no screen
          recording, no location estimate, and nothing that identifies the learner. For teacher
          and admin accounts, PostHog may also record how you use our screens (anything you
          type into a form is hidden, and recordings are deleted after 30 days) and estimate
          your city from your internet address.
        </p>

        <p className="leading-relaxed theme-text-muted">
          For the full detail on what we collect and why, read our{' '}
          <Link to="/privacy" className="underline theme-accent-text font-bold">Privacy Policy</Link>
          {' '}and{' '}
          <Link to="/terms" className="underline theme-accent-text font-bold">Terms &amp; Conditions</Link>.
          We never sell your data or use third-party advertising trackers.
        </p>
      </LegalLayout>
    </>
  )
}
