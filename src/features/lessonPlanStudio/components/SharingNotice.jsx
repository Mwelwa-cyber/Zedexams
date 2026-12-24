import { useState } from 'react'
import { Link } from 'react-router-dom'

const KEY = 'zedexams:plan-sharing-note'

function dismissed(uid) {
  try {
    return localStorage.getItem(`${KEY}:${uid}`) === '1'
  } catch {
    return false
  }
}

/**
 * One line beside Save: saved plans are shared with other teachers. Stays until
 * the teacher closes it, once per account on this device.
 */
export default function SharingNotice({ uid }) {
  const [closed, setClosed] = useState(() => dismissed(uid))
  if (closed) return null
  const close = () => {
    setClosed(true)
    try {
      localStorage.setItem(`${KEY}:${uid}`, '1')
    } catch { /* storage off: it comes back next visit */ }
  }
  return (
    <p data-testid="sharing-notice" className="lps-share-note">
      <span>
        Other teachers can copy your saved plans, without your name, school or private notes.{' '}
        <Link to="/settings/advanced">Change this</Link>
      </span>
      <button type="button" onClick={close} aria-label="Close this message">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </p>
  )
}
