/**
 * Android app: whether this phone rings when the Focus room's time is up, said
 * beside the timer, with the one step that is missing. The phone's permission
 * is asked only when the learner presses the button here.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  askPhoneNotifications, canOpenPhoneSettings, openOnTimeSettings, openPhoneNotificationSettings,
  phoneCanRingOnce, phoneStatus,
} from '../../../services/notifications/phoneNotifications'
import { FOCUS_SOUND_EVENT } from '../lib/focusEffects'

export default function PhoneRingNote() {
  const [status, setStatus] = useState(null)
  const canRing = phoneCanRingOnce()

  const read = useCallback(() => phoneStatus().then(setStatus), [])
  useEffect(() => {
    if (!canRing) return undefined
    const onVisible = () => { if (document.visibilityState === 'visible') read() }
    read()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [canRing, read])

  const ask = async () => {
    const next = await askPhoneNotifications()
    if (!next) return
    setStatus(next)
    window.dispatchEvent(new Event(FOCUS_SOUND_EVENT))
  }

  if (canRing && !status) return null
  const allowed = status?.notifications === 'granted' && status.focusOn !== false
  if (allowed) {
    const late = status.onTimeSetting && status.onTime === false
    return (
      <div className="zs-focus-ring-note">
        <p>{late ? 'This phone rings when time is up, but it may ring late.' : 'This phone rings once when time is up, even with the screen off.'}</p>
        {late && <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-second" onClick={openOnTimeSettings}>Ring on time</button>}
      </div>
    )
  }
  const canAsk = status?.notifications === 'prompt'
  return (
    <div className="zs-focus-ring-note">
      <p>Keep ZedExams open on the screen to hear when time is up.</p>
      {canRing && canAsk && <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-second" onClick={ask}>Ring with the screen off</button>}
      {canRing && !canAsk && canOpenPhoneSettings() && (
        <>
          <p>To let it ring with the screen off, turn on notifications for ZedExams.</p>
          <button type="button" className="lhx-btn lhx-btn-sm lhx-btn-second" onClick={openPhoneNotificationSettings}>Open phone settings</button>
        </>
      )}
    </div>
  )
}
