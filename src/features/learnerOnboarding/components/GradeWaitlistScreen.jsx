/**
 * GradeWaitlistScreen — what a learner sees when their grade exists in the
 * curriculum but has not opened yet.
 *
 * The screen this replaces is the one we would have shipped by accident.
 * Narrowing the wizard's grade list on its own bounces an existing Grade 5
 * learner back into onboarding, where the only grade on offer is 7 — so a
 * rollout decision silently rewrites a child's profile. This screen exists so
 * that the grade is kept and the choice is theirs.
 *
 * Two rules the copy holds to:
 *
 *   1. IT PROMISES NOTHING WE HAVE NOT BUILT. There is no "we'll email you the
 *      moment it opens", because nothing sends that email. What it says is
 *      true today: the account is saved and the grade is kept.
 *
 *   2. IT IS NEVER A DEAD END. Two things a learner of any grade can use today
 *      (Zedphonics and the past papers, both outside the grade gate), then
 *      change grade (the wizard, the one place a grade is chosen) and sign out. A screen a child
 *      cannot leave is the failure mode `LearnerOnlyRoute` was careful about
 *      for teachers, and it applies here too.
 */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import Icon from '../../../shared/components/Icon'
import { BookOpen, ChevronRight, Clock, FileText, LogOut } from '../../../shared/components/icons'
import { LEARNER_GRADES } from '../../../config/curriculum'
import '../../../shared/styles/learnerPalette.css'
import { choseToSignOut } from '../../../shared/utils/signedOutPage'

/** "Grade 7" / "Grade 4 and Grade 5" / "Grades 4, 5 and 7" — for the copy. */
function liveGradeList() {
  const labels = LEARNER_GRADES.map((g) => `Grade ${g}`)
  if (labels.length <= 1) return labels[0] ?? 'another grade'
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`
}

// Both open for a learner in any grade: neither route sits behind the grade gate.
const OPEN_NOW = [
  { to: '/zedphonics', icon: BookOpen, title: 'Zedphonics', sub: 'Hear the sound of every letter' },
  { to: '/papers?grade=7', icon: FileText, title: 'Grade 7 past papers', sub: 'See what the exam is like' },
]

export default function GradeWaitlistScreen() {
  const { userProfile, logout } = useAuth()
  const navigate = useNavigate()
  const grade = userProfile?.grade
  const [askSignOut, setAskSignOut] = useState(false)

  return (
    <div className="learner-palette theme-bg flex justify-center px-0 py-3 sm:p-6">
      <div className="theme-card border theme-border rounded-3xl w-full max-w-md p-5 sm:p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl theme-bg-subtle theme-text">
          <Icon as={Clock} size="lg" strokeWidth={2.1} />
        </div>

        <h1 className="text-display-md theme-text mb-2">
          {grade ? `Grade ${grade} is coming soon` : 'Your grade is coming soon'}
        </h1>

        <p className="theme-text-muted text-body-sm mb-2">
          We are still making the work for {grade ? `Grade ${grade}` : 'your grade'}.
          Your account is saved and your grade is kept.
        </p>

        <h2 className="mt-6 mb-2 text-left text-sm font-black theme-text">Things you can do now</h2>
        <ul className="mb-6 flex flex-col gap-2.5">
          {OPEN_NOW.map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                className="flex min-h-[56px] items-center gap-3 rounded-2xl border theme-border theme-bg-subtle px-3.5 py-2.5 text-left"
              >
                <Icon as={item.icon} size="md" className="flex-shrink-0 theme-text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black theme-text">{item.title}</span>
                  <span className="block text-xs font-bold theme-text-muted">{item.sub}</span>
                </span>
                <Icon as={ChevronRight} size="sm" className="flex-shrink-0 theme-text-muted" />
              </Link>
            </li>
          ))}
        </ul>

        <p className="theme-text-muted text-body-sm mb-3">
          Are you really in {liveGradeList()}? It is open today.
        </p>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          onClick={() => navigate('/setup?step=grade')}
        >
          Change my grade
        </Button>

        <Button
          variant="ghost"
          size="lg"
          fullWidth
          className="mt-3"
          leadingIcon={<Icon as={LogOut} size="sm" />}
          onClick={() => setAskSignOut(true)}
        >
          Sign out
        </Button>
        <ConfirmDialog
          open={askSignOut}
          emphasis="cancel"
          title="Sign out of ZedExams?"
          message="You will need to sign in again to come back."
          cancelLabel="Stay signed in"
          confirmLabel="Sign out"
          onCancel={() => setAskSignOut(false)}
          onConfirm={() => { setAskSignOut(false); choseToSignOut(); logout() }}
        />
      </div>
    </div>
  )
}
