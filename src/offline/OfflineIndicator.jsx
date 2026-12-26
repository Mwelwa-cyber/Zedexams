/**
 * OfflineIndicator — the unobtrusive status pill (Objective 8), and since
 * 2026-12-20 the ONLY offline notice: the bar across the top of every page and
 * the learner's second "showing saved data" line were removed so a page shows
 * one notice, not three (operator's pick). Shows nothing at all in the calm
 * "online" state; surfaces a small, theme-aware badge for offline / syncing /
 * updating / waiting / saved-offline. Fixed to a corner so it never shifts
 * layout. On a phone it is bottom-LEFT, above the learner tab bar
 * (`--lhx-nav-h`) or the teacher's floating dock (`--teacher-dock-h`, 0 while the
 * dock is slid away), because bottom-right is where the
 * Focus room timer pill sits above that bar. From `lg` (side menu on the left,
 * no tab bar) it moves to bottom-right, clear of the menu. It is
 * pointer-events-none, so it never blocks a tap on anything beneath it.
 *
 * Offline can last all day, and the full line then sat on words and buttons.
 * So it says the whole thing for five seconds, then shrinks to "Offline", and
 * says it in full again when the state changes. A page with its own offline
 * line (marking attendance) sets `data-own-offline-note` on <html> while that
 * line shows, and this one stays away (the rule is in index.css).
 *
 * Mounted once inside <App />. Reads everything from useOffline().
 */
import { useEffect, useState } from 'react'
import { useOffline } from './OfflineContext.jsx'
import {
  CloudIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/solid'

const TONE_CLASSES = {
  warn: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700',
  info: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-900/40 dark:text-sky-200 dark:border-sky-700',
  good: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-700',
  neutral: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
}

function ToneIcon({ status, STATUS }) {
  if (status === STATUS.SYNCING || status === STATUS.UPDATING) {
    return <ArrowPathIcon className="h-3.5 w-3.5 zx-rotating" aria-hidden="true" />
  }
  if (status === STATUS.SAVED_OFFLINE) {
    return <CheckCircleIcon className="h-3.5 w-3.5" aria-hidden="true" />
  }
  if (status === STATUS.OFFLINE || status === STATUS.WAITING) {
    return <ExclamationTriangleIcon className="h-3.5 w-3.5" aria-hidden="true" />
  }
  return <CloudIcon className="h-3.5 w-3.5" aria-hidden="true" />
}

const FULL_MS = 5000

export default function OfflineIndicator() {
  const { showIndicator, label, tone, status, STATUS } = useOffline()
  const [shrunk, setShrunk] = useState(null) // the state that has been read
  useEffect(() => {
    setShrunk(null)
    if (status !== STATUS.OFFLINE) return undefined
    const id = setTimeout(() => setShrunk(status), FULL_MS)
    return () => clearTimeout(id)
  }, [status, STATUS.OFFLINE])
  if (!showIndicator) return null

  return (
    <div
      className="zx-offline-note zx-hide-on-keyboard pointer-events-none fixed left-3 bottom-[calc(var(--teacher-dock-h,var(--lhx-nav-h,0px))+12px+env(safe-area-inset-bottom,0px))] z-[60] lg:left-auto lg:right-3 lg:bottom-3"
      role="status"
      aria-live="polite"
    >
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur ${TONE_CLASSES[tone] || TONE_CLASSES.neutral}`}
      >
        <ToneIcon status={status} STATUS={STATUS} />
        {shrunk === status ? 'Offline' : label}
      </span>
    </div>
  )
}
