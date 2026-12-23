// src/features/notes/components/LearnerOnboarding.jsx
//
// Shown the first time a signed-in user lands on /notes without a grade
// on their Firestore profile. Captures the grade and writes it via
// AuthContext's `updateLearnerGrade` (which also updates the local profile
// state, flipping the gate to 'ready' on the next render).
//
// Only the grades open to learners (LEARNER_GRADES) can be picked. The rest
// are visible but disabled — they signal the roadmap. `active` on ALL_GRADES
// is an authoring flag and must not be read here.

import { useState } from 'react'
import { GraduationCap, Lock, BookOpen } from '../../../shared/components/icons'
import { useAuth } from '../../../contexts/AuthContext'
import { ALL_GRADES, isLearnerGrade } from '../../../config/curriculum'
import { friendlyMessage } from '../../../utils/friendlyErrors'
import '../../../shared/styles/learnerTheme.css'
import '../styles/notesWelcome.css'

export function LearnerOnboarding({ user, onDone }) {
  const { updateLearnerGrade } = useAuth()
  const [grade, setGrade] = useState(null)
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState(null)

  const handleSubmit = async () => {
    if (!grade || busy) return
    setBusy(true)
    setError(null)
    try {
      await updateLearnerGrade(grade)
      onDone?.()
    } catch (err) {
      console.error(err)
      setError(friendlyMessage(err, 'Could not save your grade. Try again.'))
      setBusy(false)
    }
  }

  return (
    <div className="lhx lhx-bare" style={{ minHeight: '100vh' }}>
      <div className="lhx-page">
        <div className="notes-welcome">
          <div className="notes-welcome-icon" aria-hidden="true">
            <BookOpen size={22} strokeWidth={2.5} />
          </div>
          <p className="notes-welcome-kicker">Welcome to ZedExams Notes</p>
          <h1 className="lhx-page-title">Hi {firstName(user)}, pick your grade</h1>
          <p className="lhx-page-sub">
            We'll show you only the notes for your grade. You can change this later from your profile.
          </p>

          <section className="lhx-card notes-welcome-card">
            <p className="notes-welcome-label">
              <GraduationCap size={14} /> Open now
            </p>
            <div className="notes-welcome-grid">
              {ALL_GRADES.filter(g => isLearnerGrade(g.value)).map(g => (
                <GradeButton
                  key={g.value}
                  grade={g.value}
                  selected={grade === g.value}
                  onClick={() => setGrade(g.value)}
                />
              ))}
            </div>

            <p className="notes-welcome-label">
              <Lock size={14} /> Coming soon
            </p>
            <div className="notes-welcome-grid is-soon">
              {ALL_GRADES.filter(g => !isLearnerGrade(g.value)).map(g => (
                <GradeButton
                  key={g.value}
                  grade={g.value}
                  disabled
                />
              ))}
            </div>
          </section>

          {error && <div className="notes-welcome-error">{error}</div>}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!grade || busy}
            className="lhx-btn lhx-btn-primary lhx-btn-block"
          >
            {busy ? (
              <><span className="zx-spin" aria-hidden="true" /> Saving…</>
            ) : (
              <>Continue to my notes</>
            )}
          </button>

          <p className="notes-welcome-who">Signed in as {user?.email}</p>
        </div>
      </div>
    </div>
  )
}

function GradeButton({ grade, selected, disabled, onClick }) {
  if (disabled) {
    return (
      <button
        type="button"
        disabled
        aria-disabled="true"
        aria-label={`Grade ${grade} — coming soon`}
        title="Coming soon"
        className="notes-grade"
      >
        <span className="notes-grade-word">Grade</span>
        <span className="notes-grade-num">{grade}</span>
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="notes-grade"
    >
      <span className="notes-grade-word">Grade</span>
      <span className="notes-grade-num">{grade}</span>
    </button>
  )
}

function firstName(user) {
  if (user?.displayName) return user.displayName.split(' ')[0]
  if (user?.email)       return user.email.split('@')[0]
  return 'there'
}
