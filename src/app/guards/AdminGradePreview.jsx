/**
 * AdminGradePreview — how a staff account sees the learner side.
 *
 * The learner app loads almost everything BY GRADE: Home's subjects, notes,
 * quizzes, the daily quiz (whose grade the server reads off the profile and
 * never takes as a parameter). An admin account has no grade, so "Learner
 * view" used to open a Home with nothing on it — not an error, just every
 * grade-scoped read short-circuiting on `!grade`.
 *
 * So an admin PICKS a grade to preview. It is saved as `grade` on the admin's
 * own profile, because that is the one place every learner surface — and the
 * daily-quiz callable — already reads. Two consequences are handled where
 * they arise rather than here:
 *
 *   • any CATALOGUE grade may be previewed, not only the ones open to
 *     learners, since checking a grade before it opens is the point;
 *   • a staff account never ranks: `gamesLeaderboardCore` and the daily
 *     quiz's `mayRank` both refuse the role.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { GRADES, isLearnerGrade } from '../../config/curriculum'

/** The admin's stored preview grade, or null when it is not a catalogue grade. */
export function adminPreviewGrade(profile) {
  const n = Number(String(profile?.grade ?? '').trim())
  return GRADES.includes(n) ? n : null
}

export function AdminGradePicker({ current = null, onDone }) {
  const { updateLearnerGrade } = useAuth()
  const [saving, setSaving] = useState(null)
  const [error, setError] = useState('')

  const choose = async (grade) => {
    if (saving !== null) return
    setSaving(grade)
    setError('')
    try {
      if (grade !== current) await updateLearnerGrade(grade)
      onDone?.(grade)
    } catch {
      setError('Could not save the grade. Check your connection and try again.')
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="min-h-screen theme-bg flex items-center justify-center p-6">
      <div className="theme-card border theme-border rounded-3xl shadow-xl w-full max-w-md p-8">
        <h1 className="text-display-md theme-text mb-2">View the learner side as…</h1>
        <p className="theme-text-muted text-body-sm mb-5">
          Learner pages load by grade, and an admin account has none. Pick the grade to
          look at. You can change it at any time, and you will not appear on any leaderboard.
        </p>

        <div className="grid grid-cols-2 gap-3" role="group" aria-label="Grade to preview">
          {GRADES.map((grade) => (
            <button
              key={grade}
              type="button"
              onClick={() => choose(grade)}
              disabled={saving !== null}
              aria-pressed={grade === current}
              className={`rounded-2xl border px-4 py-3 text-left min-h-[44px] transition ${
                grade === current ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-border theme-text'
              }`}
            >
              <span className="block font-bold">{saving === grade ? 'Saving…' : `Grade ${grade}`}</span>
              <span className="block text-xs opacity-80">
                {isLearnerGrade(grade) ? 'Open to learners' : 'Not open to learners yet'}
              </span>
            </button>
          ))}
        </div>

        {error && <p role="alert" className="mt-4 text-sm" style={{ color: 'var(--danger-fg, #B42318)' }}>{error}</p>}

        <Link to="/admin" className="mt-6 inline-block text-sm font-semibold theme-accent-text underline">
          Back to admin
        </Link>
      </div>
    </div>
  )
}

export function AdminPreviewBar({ grade, onChange }) {
  return (
    <div
      role="region"
      aria-label="Admin preview"
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-2 text-sm font-semibold"
      style={{ background: '#0F1B2D', color: '#FFFFFF' }}
    >
      <span>Admin preview · Grade {grade}{isLearnerGrade(grade) ? '' : ' (not open to learners yet)'}</span>
      <button type="button" onClick={onChange} className="underline min-h-[44px] sm:min-h-0">
        Change grade
      </button>
      <Link to="/admin" className="underline" style={{ color: '#FFFFFF' }}>
        Back to admin
      </Link>
    </div>
  )
}
