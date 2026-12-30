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
//   Text size           → the size of the words on this device (utils/learnerTextSize)
//   Sound & effects     → the quiz and game mutes on this device (utils/allSounds)
//   Push notifications  → notificationPrefs.channels.push
//   Study reminders     → notificationPrefs.categories.learning
//   App news            → notificationPrefs.categories.announcements
//   Quiet hours         → notificationPrefs.quietHours.enabled
//
// Three rows the mockup draws are NOT here, because the product has no
// such thing and a control that cannot work must not be drawn:
// "Challenge invites" (there is no learner-to-learner challenge — the
// duel races Zed, our robot) and a separate "Streak reminder" (streak
// and daily-practice nudges are one notification category server-side,
// so two switches would silently move the same flag). "Daily goal" is the
// third: it stored a number of minutes and nothing measures study time.
//
// The remaining rows navigate into the existing detail panels rather
// than reimplementing flows that carry real weight: Name & avatar and
// Delete account go to the account panel (which holds the LEGAL-003
// re-authentication), Report a problem goes to the help panel's contact
// dialog, Downloads & storage to the offline library.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useTheme } from '../../../contexts/ThemeContext'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs'
import { requestPushPermission } from '../../../services/notifications/fcm'
import { canOpenPhoneSettings, openPhoneNotificationSettings } from '../../../services/notifications/phoneNotifications'
import usePushStatus from '../../../hooks/usePushStatus'
import useInstalledApp from '../../../utils/installedApp'
import useAllSounds from '../lib/useAllSounds'
import { useBlopOn } from '../../blopWelcome'
import { guardianRow, planRowValue } from '../lib/settingsRows'
import SettingsGroup from '../components/SettingsGroup'
import { LEARNING_LABEL } from '../sections'
import { pushProblem, pushShownOn } from '../lib/pushHelp'
import { isNativePlatform } from '../../../utils/runtime'
import { isAdminRole } from '../../../utils/permissions'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import useLearnerBackground from '../../../shared/hooks/useLearnerBackground.js'
import { backgroundName } from '../../../shared/utils/learnerBackground.js'
import useLearnerTheme from '../../../shared/hooks/useLearnerTheme.js'
import { learnerThemeName } from '../../../shared/utils/learnerThemeColour.js'
import useLearnerText from '../../../shared/hooks/useLearnerText.js'
import { learnerTextName } from '../../../shared/utils/learnerTextSize.js'

const CHILDLINE = 'Childline Zambia · 116 · free call'

const NOT_SAVED = 'That did not save. Check your internet and try again.'

/** A phone can dial from the row itself; a computer shows the help page. */
function canCall() {
  return isNativePlatform()
    || Boolean(globalThis.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches)
}

// The learner design system already has one switch — a role="switch"
// button (learnerTheme.css `.lhx-switch`), used by the timetable's
// reminder toggle. Reused rather than duplicated. On a settings row a
// switch that is on is green (settingsGroup.css), the same as the
// switches on the detail pages.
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

function ToggleRow({ icon, title, desc, checked, onChange, disabled, note, action }) {
  return (
    <div className="lhx-set-row">
      <span className="lhx-set-ic" aria-hidden="true">{icon}</span>
      <span className="lhx-set-txt">
        <span className="lhx-set-title" style={{ display: 'block' }}>{title}</span>
        {desc && <span className="lhx-set-desc" style={{ display: 'block' }}>{desc}</span>}
        <span className="lhx-set-note" role="status">{note}</span>
        {action}
      </span>
      <Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  )
}

function LinkRow({ icon, title, desc, value, onClick, href, danger = false }) {
  const Tag = href ? 'a' : 'button'
  return (
    <Tag
      {...(href ? { href } : { type: 'button', onClick })}
      className={`lhx-set-row ${danger ? 'lhx-set-danger' : ''}`}
    >
      <span className="lhx-set-ic" aria-hidden="true">{icon}</span>
      <span className="lhx-set-txt">
        <span className="lhx-set-title" style={{ display: 'block' }}>{title}</span>
        {desc && <span className="lhx-set-desc" style={{ display: 'block' }}>{desc}</span>}
      </span>
      {value && <span className="lhx-set-val">{value}</span>}
      <span className="lhx-set-chev" aria-hidden="true">›</span>
    </Tag>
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
  const [themeColour] = useLearnerTheme()
  const [textSize] = useLearnerText()
  const back = useBackTo('/profile')
  const { userProfile, currentUser, updateProfileFields } = useAuth()
  const { theme, setThemeMode } = useTheme()

  // Optimistic local mirror: the switch moves at once and the write
  // follows, so a slow round-trip never looks like a dead control.
  const [pending, setPending] = useState({})
  const merged = useMemo(() => ({ ...userProfile, ...pending }), [userProfile, pending])

  const notif = useMemo(() => normalizeNotificationPrefs(merged?.notificationPrefs), [merged])
  // The newest prefs, for a handler that finishes after a wait (setPush).
  const notifRef = useRef(notif)
  useEffect(() => { notifRef.current = notif }, [notif])
  const [soundsOn, setSoundsOn] = useAllSounds()
  const [blopOn, setBlopOn] = useBlopOn()
  const guardian = useMemo(() => guardianRow(userProfile), [userProfile])
  const plan = useMemo(() => planRowValue(userProfile), [userProfile])

  const night = theme === 'midnight'
  const installed = useInstalledApp()
  const version = installed
    ? `${installed.version}${installed.build ? ` (${installed.build})` : ''}`
    : (!isNativePlatform() && import.meta.env?.VITE_APP_VERSION) || null

  // What went wrong with a switch, said under that switch: { row, text }.
  const [problem, setProblem] = useState(null)
  const noteFor = (row) => (problem?.row === row ? problem.text : '')

  const save = (patch, row) => {
    setProblem(null)
    setPending((p) => ({ ...p, ...patch }))
    Promise.resolve(updateProfileFields?.(patch)).catch(() => {
      // Roll the mirror back so the switch reflects what is stored.
      setPending((p) => {
        const next = { ...p }
        for (const k of Object.keys(patch)) delete next[k]
        return next
      })
      setProblem({ row, text: NOT_SAVED })
    })
  }

  // Writes a MODE, not a palette — see the note on LearnerHeader's NightToggle.
  // Turning Night off is "I want light", which has to outrank the device's
  // colour scheme in every context, not only the one holding this key.
  const setNight = (on) => setThemeMode(on ? 'dark' : 'light')

  const setNotif = (patch, row) => save({ notificationPrefs: { ...notif, ...patch } }, row)
  const setCategory = (key, on) => setNotif({ categories: { ...notif.categories, [key]: on } }, key)

  // A push channel that is "on" with no FCM token on this device has nowhere
  // to deliver, so turning it on asks the OS for permission and registers the
  // token. Nothing is saved until the device says yes: a refusal here must not
  // stop the alerts on the learner's other phone. (panels/NotificationsPanel.jsx
  // has the same switch.)
  const { permission, setStatus, recheck } = usePushStatus(currentUser?.uid)
  const [asking, setAsking] = useState(false)
  const setPush = async (on) => {
    setProblem(null)
    if (!on) { setNotif({ channels: { ...notif.channels, push: false } }, 'push'); return }
    setAsking(true) // the switch moves at the tap; the device's answer settles it
    const result = await requestPushPermission(currentUser?.uid).catch(() => 'error')
    const now = await recheck()
    // Allowed but not connected ('error') is off on this device too.
    if (result !== 'granted') setStatus({ ...now, permission: result || 'error' })
    setAsking(false)
    if (result === 'granted') {
      // The newest choices: another switch may have moved while the prompt was open.
      const saved = notifRef.current
      if (!saved.channels.push) save({ notificationPrefs: { ...saved, channels: { ...saved.channels, push: true } } }, 'push')
    } else {
      setProblem({ row: 'push', text: pushProblem(result, { native: isNativePlatform() }) })
    }
  }

  useSectionAnchor()

  return (
    <>
      <SeoHelmet title="Settings" path="/settings" noIndex />
      <LearnerPageTop back={back} title="Settings" />

      {/* A row has a second line only where the title does not already say
          it: "Night mode" and "Push notifications" need no explanation. */}
      <SettingsGroup id="set-appearance" title="Appearance">
        <ToggleRow
          icon="🌙" title="Night mode"
          checked={night} onChange={setNight}
        />
        <LinkRow
          icon="🔠" title="Text size" value={learnerTextName(textSize)}
          onClick={() => navigate('/settings/text-size')}
        />
        <ToggleRow
          icon="🔊" title="Sound & effects"
          checked={soundsOn} onChange={setSoundsOn}
        />
        <ToggleRow
          icon="👋" title="Blop, your study friend" desc="Waits in the corner. Tap Blop for help"
          checked={blopOn} onChange={setBlopOn}
        />
        <LinkRow
          icon="🖼️" title="Background" value={backgroundName(background)}
          onClick={() => navigate('/settings/background')}
        />
        <LinkRow
          icon="🎨" title="Theme colour" value={learnerThemeName(themeColour)}
          onClick={() => navigate('/settings/theme')}
        />
      </SettingsGroup>

      <SettingsGroup id="set-notifications" title="Notifications">
        <ToggleRow
          icon="📲" title="Push notifications"
          checked={asking || pushShownOn(notif.channels.push, permission)}
          onChange={setPush} note={noteFor('push')}
          action={permission === 'denied' && canOpenPhoneSettings() && (
            <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm mt-2" onClick={openPhoneNotificationSettings}>Open phone settings</button>
          )}
        />
        <ToggleRow
          icon="⏰" title="Study reminders" desc="Daily practice and your streak"
          checked={notif.categories.learning}
          onChange={(on) => setCategory('learning', on)} note={noteFor('learning')}
        />
        <ToggleRow
          icon="📣" title="App news"
          checked={notif.categories.announcements}
          onChange={(on) => setCategory('announcements', on)} note={noteFor('announcements')}
        />
        <ToggleRow
          icon="🌙" title="Quiet hours"
          desc={`No alerts ${notif.quietHours.start} – ${notif.quietHours.end}`}
          checked={notif.quietHours.enabled}
          onChange={(on) => setNotif({ quietHours: { ...notif.quietHours, enabled: on } }, 'quiet')} note={noteFor('quiet')}
        />
      </SettingsGroup>

      <SettingsGroup id="set-learning" title="Learning">
        <LinkRow
          icon="📚" title={LEARNING_LABEL}
          onClick={() => navigate('/settings/learning')}
        />
      </SettingsGroup>

      <SettingsGroup id="set-account" title="Account">
        <LinkRow
          icon="🙂" title="Name & avatar"
          value={userProfile?.displayName?.split(/\s+/)[0] || null}
          onClick={() => navigate('/settings/profile')}
        />
        <LinkRow
          icon="⭐" title="My plan" value={plan}
          onClick={() => navigate('/my-subscription')}
        />
        {/* A LinkRow, not an InfoRow. The parent app tells guardians "your
            child finds this in their app under Settings → Guardian", and
            until this row had a destination that sentence was false: the
            family-code panel lived at a section a learner could not reach.
            It is also where a child now answers "is this your grown-up?"
            when somebody redeems their code. */}
        <LinkRow
          icon="🛡️" title="Guardian"
          desc={guardian.desc}
          value={guardian.value}
          onClick={() => navigate('/settings/guardian')}
        />
        <LinkRow
          icon="⬇️" title="Downloads & storage" desc="Offline papers and notes"
          onClick={() => navigate('/offline')}
        />
        <LinkRow
          icon="📦" title="Your data" desc="Download your account details"
          onClick={() => navigate('/settings/data')}
        />
      </SettingsGroup>

      <SettingsGroup id="set-security" title="Privacy & safety">
        <LinkRow icon="🚩" title="Report a problem" onClick={() => navigate('/settings/help?report=1')} />
        <LinkRow
          icon="☎️" title="Get help" desc={CHILDLINE}
          {...(canCall() ? { href: 'tel:116' } : { onClick: () => navigate('/settings/help') })}
        />
        {/* An admin sees this screen too. Their account is removed by a super
            admin; the server refuses it here (requestAccountDeletion). */}
        {!isAdminRole(userProfile) && (
          <LinkRow
            icon="🗑️" title="Delete account" desc="Read what happens first" danger
            onClick={() => navigate('/settings/delete')}
          />
        )}
      </SettingsGroup>

      <div className="lhx-set-footer">
        ZedExams{version ? ` · v${version}` : ''} · Made for Zambian learners 🇿🇲
      </div>
    </>
  )
}
