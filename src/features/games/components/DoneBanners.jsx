import { Link } from 'react-router-dom'
import {
  CheckBadgeIcon,
  SparklesIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/solid'
import { useAuth } from '../../../contexts/AuthContext'
import { unsavedScoreLine } from '../lib/boardStanding'

/**
 * Shared banners shown on every game engine's "Done" screen.
 */

export function SaveBanner({ saveResult }) {
  const { currentUser } = useAuth()

  if (!saveResult) {
    return (
      <Banner
        tone="slate"
        icon={SparklesIcon}
        title="Saving your score"
        description="This takes a moment."
      />
    )
  }

  if (saveResult.ok) {
    return (
      <Banner
        tone="emerald"
        icon={CheckBadgeIcon}
        title="Score saved"
        description="You can see it in your game history."
      />
    )
  }

  if (saveResult.skipped && saveResult.reason === 'not_signed_in') {
    return (
      <div className="zx-card rounded-[18px] bg-amber-100 p-4 text-amber-900">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border-2 border-slate-900 bg-white text-amber-600">
            <SparklesIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black">Sign in to save this score.</p>
            <p className="mt-1 text-sm leading-6">
              Your points, badges and best scores are kept when you are signed in.{' '}
              <Link to={`/login?redirect=${encodeURIComponent(window.location.pathname)}`} className="font-black underline">
                Sign in
              </Link>
              {currentUser && <span> (currently signed in as {currentUser.email})</span>}
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Banner
      tone="rose"
      icon={ExclamationTriangleIcon}
      title="We couldn't save that round"
      description={unsavedScoreLine(saveResult.standing, saveResult.reason)}
    />
  )
}

/**
 * Today's daily challenge, on the end screen. "Challenge days", never
 * "streak": Home's streak counts any learning, so the two numbers differ.
 */
export function StreakBanner({ result }) {
  if (!result?.isDaily) return null

  if (result.wasAlreadyCountedToday) {
    return (
      <Banner
        tone="amber"
        icon={SparklesIcon}
        title="Daily challenge already counted today"
        description={`Challenge days in a row: ${result.streak}. Come back tomorrow for a new one.`}
      />
    )
  }

  if (result.bumped) {
    return (
      <Banner
        tone="amber"
        icon={CheckBadgeIcon}
        title="Daily challenge done"
        description={`Challenge days in a row: ${result.streak}.${result.longestStreak > result.streak ? ` Your most so far is ${result.longestStreak}.` : ''}`}
      />
    )
  }

  return null
}

function Banner({ icon, title, description, tone = 'slate' }) {
  const Icon = icon
  const toneClass = {
    emerald: 'bg-emerald-100 text-emerald-900',
    amber:   'bg-amber-100 text-amber-900',
    rose:    'bg-rose-100 text-rose-900',
    slate:   'bg-white text-slate-900',
  }
  const iconTone = {
    emerald: 'bg-white text-emerald-600',
    amber:   'bg-white text-amber-600',
    rose:    'bg-white text-rose-600',
    slate:   'bg-slate-900 text-white',
  }

  return (
    <div className={`zx-card rounded-[18px] p-4 ${toneClass[tone] || toneClass.slate}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border-2 border-slate-900 ${iconTone[tone] || iconTone.slate}`}>
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black">{title}</p>
          <p className="mt-1 text-sm leading-6 opacity-90">{description}</p>
        </div>
      </div>
    </div>
  )
}
