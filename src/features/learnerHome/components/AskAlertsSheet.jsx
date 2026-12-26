/**
 * AskAlertsSheet — Android app only: asks a learner, once, whether this phone
 * may show their reminders. Android itself asks only after "Turn on".
 *
 * When it may open is ../lib/askAlertsCore.js. It is marked as asked the moment
 * it opens, so closing the app on it counts as an answer too; after that
 * Settings › Notifications is the only place, and the sheet says so.
 */
import { useEffect, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import usePushStatus from '../../../hooks/usePushStatus'
import BottomSheet from '../../../shared/components/BottomSheet'
import { useToast } from '../../../shared/components/Toast'
import useConsentAnswered from '../../../shared/hooks/useConsentAnswered'
import { popupIsWaiting } from '../../../shared/utils/popupsWaiting'
import { readString, writeString } from '../../../shared/utils/safeStorage'
import { TIER, interruptionBudget, unlockSheet } from '../../../services/entitlements'
import { requestPushPermission } from '../../../services/notifications/fcm'
import { paywall } from '../../../engines/payment-engine/paywall'
import { ringWasOffered } from '../../studyTimetable'
import { capture } from '../../../utils/analytics'
import { isNativePlatform } from '../../../utils/runtime'
import { ASKED_KEY_PREFIX, accountMayBeAsked, alertLines, homeIsQuiet, phoneMayBeAsked } from '../lib/askAlertsCore'
import './askAlertsSheet.css'

export const SURFACE = 'ask-alerts'
const REQUEST = {
  tier: TIER.FULL_SCREEN,
  surface: SURFACE,
  context: null,
  // Two days of studying: not a new account, even on a new phone.
  knownAccount: true,
}

// Home gets a moment to settle, then one look every few seconds.
const FIRST_TRY_MS = 1500
const RETRY_MS = 3000
// Another window, a "+15 XP" line, or My timetable's "time to study" card.
const IN_THE_WAY = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], .zx-toast, .zs-rem'

/** `fresh`: Home's numbers are the server's, not the copy kept on this phone. */
export default function AskAlertsSheet({ studiedTwoDays = false, fresh = false, streakNote = false }) {
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || null
  const [asked] = useState(() => !uid || Boolean(readString(ASKED_KEY_PREFIX + uid)))
  const may = accountMayBeAsked(userProfile, { studiedTwoDays, asked })
  // Kept once true: Home reads its numbers again while the sheet is open.
  const [started, setStarted] = useState(false)
  useEffect(() => { if (may) setStarted(true) }, [may])
  // Only now is the phone itself asked anything.
  return started ? <Ask uid={uid} profile={userProfile} may={may} fresh={fresh} streakNote={streakNote} /> : null
}

function Ask({ uid, profile, may, fresh, streakNote }) {
  const toast = useToast()
  const { supported, permission } = usePushStatus(uid)
  const consentAnswered = useConsentAnswered()
  // '' waiting · 'ask' · 'asking' (the phone's question is open) · 'off' · 'later' · 'done'
  const [step, setStep] = useState('')
  const ready = step === '' && may && phoneMayBeAsked({ native: isNativePlatform(), supported, permission })

  useEffect(() => {
    if (!ready) return undefined
    function tryOpen() {
      const quiet = homeIsQuiet({
        fresh,
        streakNote,
        consentAnswered,
        visible: document.visibilityState !== 'hidden',
        popupOpen: paywall.isActive() || unlockSheet.isActive() || Boolean(document.querySelector(IN_THE_WAY)),
        popupWaiting: popupIsWaiting(),
        ringOffered: ringWasOffered(),
        budgetAllows: interruptionBudget.evaluate(REQUEST).allowed,
      })
      if (!quiet) return
      const key = ASKED_KEY_PREFIX + uid
      writeString(key, '1')
      // A phone that cannot remember "once" is not asked at all.
      if (!readString(key)) { setStep('done'); return }
      interruptionBudget.recordShown({ tier: TIER.FULL_SCREEN })
      capture('learner_alerts_asked')
      setStep('ask')
    }
    const first = setTimeout(tryOpen, FIRST_TRY_MS)
    const timer = setInterval(tryOpen, RETRY_MS)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [ready, fresh, streakNote, consentAnswered, uid])

  function close() {
    if (step === 'ask') {
      capture('learner_alerts_answer', { answer: 'not_now' })
      // No other pop-up straight after this one.
      interruptionBudget.recordDismissal(SURFACE)
    }
    setStep('done')
  }

  async function turnOn() {
    setStep('asking')
    const answer = await requestPushPermission(uid).catch(() => 'error')
    capture('learner_alerts_answer', { answer })
    if (answer === 'granted') {
      toast.success('Reminders are on for this phone.')
      setStep('done')
    } else {
      setStep(answer === 'error' ? 'later' : 'off')
    }
  }

  const asking = step === 'asking'
  const open = step !== '' && step !== 'done'
  const answered = step === 'off' || step === 'later'
  return (
    <BottomSheet
      look="learner"
      open={open}
      onClose={close}
      busy={asking}
      title={step === 'off' ? 'Reminders are off' : step === 'later' ? 'Nearly done' : 'Want reminders on this phone?'}
    >
      {answered ? (
        <>
          <p className="zs-ask-p" role="status">
            {step === 'off'
              ? 'That is fine. To turn them on later, open Settings, then Notifications.'
              : 'Your phone said yes, but we could not connect it. We will try again the next time you open ZedExams.'}
          </p>
          <div className="lhx-popup-actions">
            <button type="button" className="lhx-btn lhx-btn-primary" onClick={close}>OK</button>
          </div>
        </>
      ) : (
        <>
          <p className="zs-ask-p">ZedExams can send you:</p>
          <ul className="zs-ask-list">
            {alertLines(profile).map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className="zs-ask-p zs-ask-small">
            Now and then, other news from ZedExams too. You can change this any time in Settings, under Notifications.
          </p>
          <div className="lhx-popup-actions">
            <button type="button" className="lhx-btn lhx-btn-primary" onClick={turnOn} disabled={asking}>
              {asking ? 'Turning on…' : 'Turn on'}
            </button>
            <button type="button" className="lhx-btn lhx-btn-second" onClick={close} disabled={asking}>Not now</button>
          </div>
        </>
      )}
    </BottomSheet>
  )
}
