// src/features/learnerSettings/pages/LearnerSettingsPage.jsx
//
// /settings for learners — the prototype-v6 Settings screen: five
// grouped cards (Appearance · Notifications · Learning · Account ·
// Privacy & safety), real switches, and the version footer. Back goes
// to Profile, exactly as the mockup wires it.
//
// Every control here writes real state — a switch that changed nothing
// would be a lie told in the shape of a setting:
//
//   Night mode          → ThemeContext (midnight IS night)
//   Sound & effects     → learningPrefs.soundEffects
//   Push notifications  → notificationPrefs.channels.push
//   Study reminders     → notificationPrefs.categories.learning
//   Exam reminders      → notificationPrefs.categories.assessments
//   App news            → notificationPrefs.categories.announcements
//   Quiet hours         → notificationPrefs.quietHours.enabled
//   Daily goal          → learningPrefs.dailyGoal
//
// Two rows the mockup draws are NOT here, because the product has no
// such thing and a control that cannot work must not be drawn:
// "Challenge invites" (there is no learner-to-learner challenge — the
// duel races Zed, our robot) and a separate "Streak reminder" (streak
// and daily-practice nudges are one notification category server-side,
// so two switches would silently move the same flag).
//
// The remaining rows navigate into the existing detail panels rather
// than reimplementing flows that carry real weight: Name & avatar and
// Delete account go to the account panel (which holds the LEGAL-003
// re-authentication), Report a problem goes to the help panel's contact
// dialog, Downloads & storage to the offline library.

import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useTheme } from '../../../contexts/ThemeContext'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs'
import { requestPushPermission } from '../../../services/notifications/fcm'
import {
  normalizeLearningPrefs, DAILY_GOAL_OPTIONS,
} from '../lib/learnerPrefs'
import { resolveLearnerAccess } from '../../../utils/guardianConsent'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import useLearnerBackground from '../../../shared/hooks/useLearnerBackground.js'
import { backgroundName } from '../../../shared/utils/learnerBackground.js'
import useLearnerMenuColour from '../../../shared/hooks/useLearnerMenuColour.js'
import { menuColourName } from '../../../shared/utils/learnerMenuColour.js'

const CHILDLINE = 'Childline Zambia · 116'

// The learner design system already has one switch — a role="switch"
// button (learnerTheme.css `.lhx-switch`), used by the timetable's
// reminder toggle. Reused rather than duplicated; it now wears the
// mockup's indigo instead of green, since the mockup has no green
// switch anywhere.
function Switch({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="lhx-switch"
      onClick={() => onChange(!checked)}
    />
  )
}

function ToggleRow({ icon, title, desc, checked, onChange, disabled }) {
  return (
    <div className="lhx-set-row">
      <span className="lhx-set-ic" aria-hidden="true">{icon}</span>
      <span className="lhx-set-txt">
        <span className="lhx-set-title" style={{ display: 'block' }}>{title}</span>
        {desc && <span className="lhx-set-desc" style={{ display: 'block' }}>{desc}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  )
}

function LinkRow({ icon, title, desc, value, onClick, danger = false }) {
  return (
    <button type="button" className={`lhx-set-row ${danger ? 'lhx-set-danger' : ''}`} onClick={onClick}>
      <span className="lhx-set-ic" aria-hidden="true">{icon}</span>
      <span className="lhx-set-txt">
        <span className="lhx-set-title" style={{ display: 'block' }}>{title}</span>
        {desc && <span className="lhx-set-desc" style={{ display: 'block' }}>{desc}</span>}
      </span>
      {value && <span className="lhx-set-val">{value}</span>}
      <span className="lhx-set-chev" aria-hidden="true">›</span>
    </button>
  )
}

/** Scroll a `?section=` deep link to its group once the page is up. */
function useSectionAnchor() {
  const [params] = useSearchParams()
  const section = params.get('section')
  useEffect(() => {
    const anchor = section ? SECTION_ANCHORS[section] : null
    if (!anchor || typeof document === 'undefined') return
    const el = document.getElementById(anchor)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [section])
}

// The v6 screen is one scrolling page rather than a rail of panels, so a
// `?section=` deep link cannot open a tab here — there are no tabs. It
// scrolls to the matching group instead.
//
// Most of what this map used to hold has gone, and that is the settings
// route split rather than a deletion: `?section=notifications`,
// `learning`, `security` and `account` now REDIRECT to their own routes
// before this page renders (LearnerSettingsRoute → redirectForSection),
// so an anchor for them would be unreachable code that reads like a
// working feature. What is left is the one section that still lives on
// this page and nowhere else. Sections the app has no screen for
// (`progress`, `ai`, `premium`) land at the top, which is a fair answer
// to "we do not have that", where sitting on an unrelated group is not.
const SECTION_ANCHORS = {
  appearance: 'set-appearance',
}

export default function LearnerSettingsPage() {
  const navigate = useNavigate()
  const [background] = useLearnerBackground()
  const [menuColour] = useLearnerMenuColour()
  const goUp = useGoUp('/profile')
  const { userProfile, currentUser, updateProfileFields } = useAuth()
  const { theme, setThemeMode } = useTheme()

  // Optimistic local mirror: the switch moves at once and the write
  // follows, so a slow round-trip never looks like a dead control.
  const [pending, setPending] = useState({})
  const merged = useMemo(() => ({ ...userProfile, ...pending }), [userProfile, pending])

  const notif = useMemo(() => normalizeNotificationPrefs(merged?.notificationPrefs), [merged])
  const learning = useMemo(() => normalizeLearningPrefs(merged?.learningPrefs), [merged])
  const guardianGranted = useMemo(
    () => resolveLearnerAccess(userProfile).reason === 'guardian-approved',
    [userProfile],
  )

  const night = theme === 'midnight'
  const version = import.meta.env?.VITE_APP_VERSION || null

  const save = (patch) => {
    setPending((p) => ({ ...p, ...patch }))
    Promise.resolve(updateProfileFields?.(patch)).catch(() => {
      // Roll the mirror back so the switch reflects what is stored.
      setPending((p) => {
        const next = { ...p }
        for (const k of Object.keys(patch)) delete next[k]
        return next
      })
    })
  }

  // Writes a MODE, not a palette — see the note on LearnerHeader's NightToggle.
  // Turning Night off is "I want light", which has to outrank the device's
  // colour scheme in every context, not only the one holding this key.
  const setNight = (on) => setThemeMode(on ? 'dark' : 'light')

  const setNotif = (patch) => save({ notificationPrefs: { ...notif, ...patch } })
  const setCategory = (key, on) => setNotif({ categories: { ...notif.categories, [key]: on } })

  // A push channel that is "on" with no FCM token on this device has nowhere
  // to deliver, so turning it on asks the OS for permission and registers the
  // token; anything short of 'granted' puts the switch back off.
  const setPush = async (on) => {
    setNotif({ channels: { ...notif.channels, push: on } })
    if (!on) return
    let result = null
    try { result = await requestPushPermission(currentUser?.uid) } catch { result = null }
    if (result !== 'granted') {
      save({ notificationPrefs: { ...notif, channels: { ...notif.channels, push: false } } })
    }
  }

  const goalLabel = DAILY_GOAL_OPTIONS.find((o) => o.value === learning.dailyGoal)?.label
    || `${learning.dailyGoal} min`
  const cycleGoal = () => {
    const i = DAILY_GOAL_OPTIONS.findIndex((o) => o.value === learning.dailyGoal)
    const next = DAILY_GOAL_OPTIONS[(i + 1) % DAILY_GOAL_OPTIONS.length]
    save({ learningPrefs: { ...learning, dailyGoal: next.value } })
  }

  useSectionAnchor()

  return (
    <>
      <SeoHelmet title="Settings" path="/settings" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to My Profile" onClick={goUp} />
        <div className="lhx-back-title">Settings</div>
      </div>

      <div className="lhx-set-head" id="set-appearance">Appearance</div>
      <div className="lhx-set-group">
        <ToggleRow
          icon="🌙" title="Night mode" desc="Easier on the eyes at night"
          checked={night} onChange={setNight}
        />
        <ToggleRow
          icon="🔊" title="Sound & effects" desc="Taps and correct/wrong sounds"
          checked={learning.soundEffects}
          onChange={(on) => save({ learningPrefs: { ...learning, soundEffects: on } })}
        />
        <LinkRow
          icon="🖼️" title="Background" value={backgroundName(background)}
          onClick={() => navigate('/settings/background')}
        />
        <LinkRow
          icon="🎨" title="Menu colour" value={menuColourName(menuColour)}
          onClick={() => navigate('/settings/menu-colour')}
        />
      </div>

      <div className="lhx-set-head" id="set-notifications">Notifications</div>
      <div className="lhx-set-group">
        <ToggleRow
          icon="📲" title="Push notifications" desc="Alerts on your phone"
          checked={notif.channels.push}
          onChange={setPush}
        />
        <ToggleRow
          icon="⏰" title="Study reminders" desc="Daily practice and your streak"
          checked={notif.categories.learning}
          onChange={(on) => setCategory('learning', on)}
        />
        <ToggleRow
          icon="📅" title="Exam reminders" desc="Alerts as your exams get near"
          checked={notif.categories.assessments}
          onChange={(on) => setCategory('assessments', on)}
        />
        <ToggleRow
          icon="📣" title="App news" desc="New features and updates"
          checked={notif.categories.announcements}
          onChange={(on) => setCategory('announcements', on)}
        />
        <ToggleRow
          icon="🌙" title="Quiet hours"
          desc={`No alerts ${notif.quietHours.start} – ${notif.quietHours.end}`}
          checked={notif.quietHours.enabled}
          onChange={(on) => setNotif({ quietHours: { ...notif.quietHours, enabled: on } })}
        />
      </div>

      <div className="lhx-set-head" id="set-learning">Learning</div>
      <div className="lhx-set-group">
        <LinkRow icon="🎯" title="Daily goal" value={goalLabel} onClick={cycleGoal} />
      </div>

      <div className="lhx-set-head" id="set-account">Account</div>
      <div className="lhx-set-group">
        <LinkRow
          icon="🙂" title="Name & avatar"
          value={userProfile?.displayName?.split(/\s+/)[0] || null}
          onClick={() => navigate('/settings/profile')}
        />
        {/* A LinkRow, not an InfoRow. The parent app tells guardians "your
            child finds this in their app under Settings → Guardian", and
            until this row had a destination that sentence was false: the
            family-code panel lived at a section a learner could not reach.
            It is also where a child now answers "is this your grown-up?"
            when somebody redeems their code. */}
        <LinkRow
          icon="🛡️" title="Guardian"
          desc={guardianGranted ? 'Verified · manages approvals' : 'Who is linked to your account'}
          value={guardianGranted ? '✅' : null}
          onClick={() => navigate('/settings/guardian')}
        />
        <LinkRow
          icon="⬇️" title="Downloads & storage" desc="Offline papers and notes"
          onClick={() => navigate('/offline')}
        />
        <LinkRow
          icon="📦" title="Your data" desc="Download a copy of everything"
          onClick={() => navigate('/settings/data')}
        />
      </div>

      <div className="lhx-set-head" id="set-security">Privacy &amp; safety</div>
      <div className="lhx-set-group">
        <LinkRow icon="🚩" title="Report a problem" onClick={() => navigate('/settings/help')} />
        <LinkRow icon="☎️" title="Get help" desc={CHILDLINE} onClick={() => navigate('/settings/help')} />
        <LinkRow
          icon="🗑️" title="Delete account" desc="Read what happens first" danger
          onClick={() => navigate('/settings/delete')}
        />
      </div>

      <div className="lhx-set-footer">
        ZedExams{version ? ` · v${version}` : ''} · Made for Zambian learners 🇿🇲
      </div>
    </>
  )
}
