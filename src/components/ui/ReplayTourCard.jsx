/**
 * ReplayTourCard — re-trigger any first-session tour the user has
 * already dismissed (audit A8 PR 4).
 *
 * The four onboarding overlays in the app each persist a "seen"
 * flag in localStorage. This card lists every tour relevant to the
 * current user's role with a "Replay" button that:
 *   1. Removes the localStorage key
 *   2. Navigates to the surface the tour lives on, where the
 *      <OnboardingOverlay /> mount notices the missing key on next
 *      render and shows the tour again.
 *
 * Why navigate instead of reload: reload incurs an extra network
 * round-trip on a phone the learner is already using inside the
 * SPA. A push-state navigation is instant and unmount/remounts the
 * surface the same way a reload would.
 *
 * Role-aware:
 *   - Learners see Quizzes / Games tours. (The Dashboard and Lessons
 *     tours went with the pages that mounted them.)
 *   - Teachers / admins see the Teacher tour.
 *   - Everyone with a Capacitor wrapper still sees their relevant
 *     tours — localStorage is the same surface there.
 */

import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdmin } from '../../utils/permissions'

const LEARNER_TOURS = [
  {
    id: 'quizzes',
    title: 'Quizzes tour',
    description: 'How filters and daily attempts work.',
    storageKey: 'zedexams:quizzes-onboarded',
    path: '/quizzes/all',
    icon: '✏️',
  },
  {
    id: 'games',
    title: 'Games tour',
    description: 'Daily challenge, badges, and the global leaderboard.',
    storageKey: 'zedexams:games-onboarded',
    path: '/games',
    icon: '🎮',
  },
]

const TEACHER_TOURS = [
  {
    id: 'teacher',
    title: 'Teacher dashboard tour',
    description: 'A short walk around the teacher dashboard.',
    // The dashboard replays its tour from the link itself (onboardingTourCore),
    // so there is no seen-flag to clear here.
    path: '/teacher?tour=1',
    icon: '🧑‍🏫',
  },
]

function clearTourKey(key) {
  try { localStorage.removeItem(key) } catch { /* private mode */ }
}

function TourRow({ tour, onReplay }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="flex-shrink-0 w-8 h-8 rounded-lg theme-bg-subtle flex items-center justify-center text-base">
        <span aria-hidden="true">{tour.icon}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="theme-text font-bold text-sm truncate">{tour.title}</p>
        <p className="theme-text-muted text-xs leading-snug truncate">{tour.description}</p>
      </div>
      <button
        type="button"
        onClick={() => onReplay(tour)}
        className="text-xs font-bold theme-accent-text hover:underline flex-shrink-0"
      >
        Replay
      </button>
    </li>
  )
}

export default function ReplayTourCard() {
  const { userProfile } = useAuth()
  const navigate = useNavigate()
  const role = userProfile?.role

  // Pick the relevant tour list per role. Admins get teacher tours
  // since they have a teacher-style operating surface too — 'superAdmin'
  // included, which is the same thing as 'admin' everywhere else.
  const tours = role === 'teacher' || isSuperAdmin(userProfile)
    ? TEACHER_TOURS
    : LEARNER_TOURS

  function handleReplay(tour) {
    if (tour.storageKey) clearTourKey(tour.storageKey)
    navigate(tour.path)
  }

  return (
    <section className="theme-card border theme-border rounded-radius-md p-4">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <p className="theme-text font-black text-sm flex items-center gap-2">
            <span aria-hidden="true">🧭</span>
            Replay a welcome tour
          </p>
          <p className="theme-text-muted text-xs mt-0.5 max-w-prose">
            Dismissed too fast? Pick a tour below to see it again.
          </p>
        </div>
      </div>
      <ul className="divide-y divide-current/10">
        {tours.map((t) => (
          <TourRow key={t.id} tour={t} onReplay={handleReplay} />
        ))}
      </ul>
    </section>
  )
}
