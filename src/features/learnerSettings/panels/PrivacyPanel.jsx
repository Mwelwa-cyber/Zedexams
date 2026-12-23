// Privacy panel — analytics consent, profile visibility, and an honest
// "coming soon" account-safety block. Visibility reads from the normalized
// privacy prefs and commits the whole object on change. There is no "data
// sharing" or "recommendations" switch: nothing read either one, so a child who
// turned them off had changed nothing. The real
// analytics/cookie consent is delegated to <AnalyticsConsentToggle /> (which
// owns its own localStorage decision, so we never reimplement it).

import { useSettingsSave } from '../components/SaveContext'
import { Panel, Section, OptionCards, Note } from '../components/ui'
import { normalizePrivacyPrefs, PROFILE_VISIBILITY_OPTIONS } from '../lib/learnerPrefs'
import AnalyticsConsentToggle from '../../../components/ui/AnalyticsConsentToggle'

// Headerless body — composed by PrivacySecurityPanel; default keeps the Panel.
export function PrivacyBody() {
  const { commit, profile, readProfile } = useSettingsSave()

  const pv = normalizePrivacyPrefs(profile?.learnerSettings?.privacy)

  const set = (key, value) => {
    commit({ 'learnerSettings.privacy': { ...normalizePrivacyPrefs(readProfile().learnerSettings?.privacy), [key]: value } })
  }

  return (
    <>
      <Note tone="accent">
        You're in control of what you share. These settings only affect your own
        account, and you can change them any time.
      </Note>

      <Section title="Analytics" hint="Manage cookie & analytics consent.">
        <AnalyticsConsentToggle />
      </Section>

      <Section title="Profile visibility" hint="Whether your name appears on the games and Daily Quiz leaderboards.">
        <OptionCards
          options={PROFILE_VISIBILITY_OPTIONS}
          value={pv.profileVisibility}
          onChange={(v) => set('profileVisibility', v)}
        />
      </Section>

      <Section title="Safety" hint="Manage people and reports linked to your account.">
        <div className="lset-toggle">
          <div className="lset-toggle__text">
            <p className="lset-toggle__title">Blocked users</p>
            <p className="lset-toggle__hint">People you've blocked from contacting you</p>
          </div>
          <span className="lset-soon">Coming soon</span>
        </div>
        <div className="lset-toggle">
          <div className="lset-toggle__text">
            <p className="lset-toggle__title">Report history</p>
            <p className="lset-toggle__hint">Reports you've submitted and their status</p>
          </div>
          <span className="lset-soon">Coming soon</span>
        </div>
        <Note>
          If something ever feels wrong, you can always contact support and we'll
          help. These management screens are coming soon.
        </Note>
      </Section>
    </>
  )
}

export default function PrivacyPanel({ section }) {
  return (
    <Panel section={section}>
      <PrivacyBody />
    </Panel>
  )
}
