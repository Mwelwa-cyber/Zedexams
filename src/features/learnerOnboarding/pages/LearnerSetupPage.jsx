/**
 * LearnerSetupPage — the first-run setup screen, and only that.
 *
 *   pick grade → the first quiz (Today's Quiz) → its result → Home
 *
 * One question, because everything asked before the first quiz is a place to
 * give up. School and subjects are in Settings (owner, 2026-12-29).
 *
 * WHAT THIS DELIBERATELY DOES NOT DO. The role picker, the age gate, the
 * guardian-email step and the sign-in/sign-up forms already exist, and the
 * middle two are the Play-Families compliance path — the neutral age gate sits
 * in front of BOTH sign-up methods, its answer is locked to the device for 24
 * hours, and the rule lives in `signupFlowCore.resolveStep` with a plain-node
 * test behind it. This screen starts where that flow ends: an account exists.
 *
 * The chrome is hidden here (no bottom nav, no header): setup is not somewhere
 * you tab away from half-done.
 */
import { Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../onboarding.css'
import { useAuth } from '../../../contexts/AuthContext'
import { LEARNER_ACCOUNT_GRADES, LEARNER_GRADES, isLearnerGrade } from '../../../config/curriculum'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { capture } from '../../../utils/analytics'
import { buildSetupPatch, initialSetupGrade, normalizeGrade, startsWithFirstQuiz } from '../lib/setupWizardCore'
import { FIRST_QUIZ_PATH, markFirstQuizWaiting } from '../../../shared/utils/firstQuiz'
import { previousPathFor, readHistoryIdx } from '../../../shared/utils/navHistoryCore.js'
import { useBackTo } from '../../../shared/hooks/useGoBack'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { BlopHello, useBlopOn } from '../../blopWelcome'

// Grades we know but have not opened to learners yet. A learner in one of them
// is saved in their real grade and meets the waitlist screen, instead of having
// to say Grade 7 to get in.
const OTHER_GRADES = LEARNER_ACCOUNT_GRADES.filter((g) => !isLearnerGrade(g))

export default function LearnerSetupPage() {
  const { currentUser, userProfile, updateProfileFields } = useAuth()
  const navigate = useNavigate()

  const [grade, setGrade] = useState(() => initialSetupGrade(userProfile?.grade, LEARNER_GRADES))
  const [otherGrade, setOtherGrade] = useState(() => normalizeGrade(userProfile?.grade, OTHER_GRADES))
  const [showOther, setShowOther] = useState(otherGrade !== null)
  // Which button is saving: 'quiz', 'home', or '' for neither.
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  // As the profile was on opening: saving the grade changes the answer.
  // Blop says hello to somebody who has just joined, and answers the grade they tap.
  const [blopOn] = useBlopOn()
  const [tapped, setTapped] = useState(null)
  const tap = (g, open) => setTapped((t) => ({ grade: g, open, n: (t?.n ?? 0) + 1 }))
  const [firstQuiz] = useState(() => startsWithFirstQuiz(userProfile, LEARNER_GRADES))

  // Home, with no set-up screen left behind it: Back never asks the grade again.
  const goHome = () => {
    if (/^\/dashboard([?#]|$)/.test(previousPathFor(readHistoryIdx()) || '')) navigate(-1)
    else navigate('/dashboard', { replace: true })
  }

  const save = async (chosen, next) => {
    setSaving(next)
    setError('')
    try {
      await updateProfileFields(buildSetupPatch({ grade: chosen }))
    } catch {
      // Never strand a child on a dead screen: this is one profile write, so
      // the only honest recovery is to offer it again.
      setError('We couldn’t save that. Check your connection and try again.')
      setSaving('')
      return
    }
    if (!isLearnerGrade(chosen)) {
      capture('learner_setup_other_grade', { grade: chosen })
      goHome()
      return
    }
    capture('learner_setup_completed', { grade: chosen, next: firstQuiz ? next : 'home' })
    if (firstQuiz) markFirstQuizWaiting(currentUser?.uid)
    if (firstQuiz && next === 'quiz') navigate(FIRST_QUIZ_PATH, { replace: true })
    else goHome()
  }

  // Somebody who only came to change their grade can also change their mind. A
  // learner with no grade yet has nowhere else to go, so gets no way out here.
  const leave = useBackTo('/dashboard')
  const canLeave = Boolean(userProfile?.grade)
  const withBlop = firstQuiz && blopOn && !canLeave

  return (
    <div className="lhx">
      <SeoHelmet title="Set up your account" path="/setup" noIndex />
      <div className={withBlop ? 'lhx-ob has-blop' : 'lhx-ob'}>
        {withBlop && (
          <Suspense fallback={<div className="blopw-hi" aria-hidden="true" />}>
            <BlopHello uid={currentUser?.uid} name={userProfile?.displayName} tapped={tapped} />
          </Suspense>
        )}
        <div className="lhx-ob-body">
          {canLeave && (
            <div className="lhx-back-row">
              <LearnerBackButton label={leave.label} onClick={leave.go} />
              <div className="lhx-back-title">Set up</div>
            </div>
          )}

          {error && <div className="lhx-ob-error" role="alert">{error}</div>}

          <h1 className="lhx-ob-title">What grade are you in?</h1>
          <p className="lhx-ob-sub">
            {firstQuiz && otherGrade === null
              ? 'Next come 5 quick questions, so you know where to start. There is no clock.'
              : 'We’ll show only your grade’s lessons, papers and games.'}
          </p>
          <div className="lhx-ob-grades">
            {LEARNER_GRADES.map((g) => (
              <button
                key={g}
                type="button"
                className="lhx-ob-grade"
                aria-pressed={grade === g}
                onClick={() => { setGrade(g); setOtherGrade(null); tap(g, true) }}
              >
                Grade {g}
              </button>
            ))}
          </div>
          {OTHER_GRADES.length > 0 && !showOther && (
            <button type="button" className="lhx-ob-link" onClick={() => setShowOther(true)}>
              I’m in another grade
            </button>
          )}
          {OTHER_GRADES.length > 0 && showOther && (
            <div role="group" aria-label="Grades that are not open yet">
              <p className="lhx-ob-note">
                These grades are not open yet. Pick yours and we will keep it on your account.
              </p>
              <div className="lhx-ob-grades">
                {OTHER_GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className="lhx-ob-grade"
                    aria-pressed={otherGrade === g}
                    onClick={() => { setOtherGrade(g); setGrade(null); tap(g, false) }}
                  >
                    Grade {g}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* The footer is the only place the screen moves forward from. */}
        <div className="lhx-ob-foot lhx-btn-stack">
          {otherGrade !== null ? (
            <button
              type="button"
              className="lhx-btn lhx-btn-primary lhx-btn-block"
              aria-busy={Boolean(saving) || undefined}
              disabled={Boolean(saving)}
              onClick={() => save(otherGrade, 'home')}
            >
              {saving ? 'Saving…' : `Save Grade ${otherGrade}`}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="lhx-btn lhx-btn-primary lhx-btn-block"
                aria-busy={saving === 'quiz' || undefined}
                disabled={Boolean(saving) || grade === null}
                onClick={() => save(grade, 'quiz')}
              >
                {saving === 'quiz' ? 'Saving…' : firstQuiz ? 'Start my 5 questions' : 'Save'}
              </button>
              {firstQuiz && (
                <button
                  type="button"
                  className="lhx-btn lhx-btn-quiet lhx-btn-block"
                  aria-busy={saving === 'home' || undefined}
                  disabled={Boolean(saving) || grade === null}
                  onClick={() => save(grade, 'home')}
                >
                  {saving === 'home' ? 'Saving…' : 'Do this later'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
