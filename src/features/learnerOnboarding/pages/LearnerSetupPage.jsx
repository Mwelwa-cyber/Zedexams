/**
 * LearnerSetupPage — the prototype's first-run setup wizard, and only that.
 *
 *   pick grade → pick subjects → Meet Zed → notification ask
 *
 * with the four-dot progress bar the mockup draws across all four screens.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO. The prototype's onboarding also has a
 * welcome screen, a role picker, an age gate, a guardian-email step and the
 * sign-in/sign-up forms. Every one of those already exists in this app, and
 * the middle three are the Play-Families compliance path — the neutral age
 * gate sits in front of BOTH sign-up methods, its answer is locked to the
 * device for 24 hours, and the rule lives in `signupFlowCore.resolveStep`
 * with a plain-node test behind it. Rebuilding them to match a mockup would
 * mean re-deciding a compliance guarantee as a side effect of a visual
 * redesign, so this wizard starts where that flow ends: an account exists.
 *
 * The chrome is hidden here (no bottom nav, no header) per the mockup —
 * setup is not somewhere you tab away from half-done.
 */
import { useCallback, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../onboarding.css'
import { useAuth } from '../../../contexts/AuthContext'
import { GRADES, LEARNER_GRADES, getGradeSubjects, isLearnerGrade } from '../../../config/curriculum'
import { normalizeNotificationPrefs } from '../../../engines/notification-engine/notificationPrefs'
import { requestPushPermission } from '../../../services/notifications/fcm'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { capture } from '../../../utils/analytics'
import {
  SETUP_STEP, SETUP_STEPS, resolveSetupStep, stepIndex, nextStep, prevStep,
  canAdvance, buildSetupPatch, initialSetupGrade, normalizeGrade, SCHOOL_NAME_MAX_LENGTH,
} from '../lib/setupWizardCore'
import { previousPathFor, readHistoryIdx, stepBack } from '../../../shared/utils/navHistoryCore.js'
import { useBackTo } from '../../../shared/hooks/useGoBack'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'

// Grades we know but have not opened to learners yet. A learner in one of them
// is saved in their real grade and meets the waitlist screen, instead of having
// to say Grade 7 to get in.
const OTHER_GRADES = GRADES.filter((g) => !isLearnerGrade(g))

export default function LearnerSetupPage() {
  const { userProfile, currentUser, updateProfileFields } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const [grade, setGrade] = useState(() => initialSetupGrade(userProfile?.grade, LEARNER_GRADES))
  const [otherGrade, setOtherGrade] = useState(() => normalizeGrade(userProfile?.grade, OTHER_GRADES))
  const [showOther, setShowOther] = useState(otherGrade !== null)
  const [subjects, setSubjects] = useState(() =>
    Array.isArray(userProfile?.learnerSubjects) ? userProfile.learnerSubjects : [])
  // Asked here, beside the grade, since sign-up stopped asking (2026-12-20).
  // Optional: a learner who does not know how to spell it can skip it.
  const [school, setSchool] = useState(() =>
    (typeof userProfile?.school === 'string' ? userProfile.school : ''))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // The URL proposes; resolveSetupStep decides. Same contract as the sign-up
  // flow: a deep link, a refresh and the back button all go through one rule.
  const step = resolveSetupStep({ requested: params.get('step'), grade })

  const goto = useCallback((next, options) => {
    if (!next) return
    const p = new URLSearchParams(params)
    p.set('step', next)
    setParams(p, options)
  }, [params, setParams])

  // Subject chips come from the grade the learner just picked, so the list
  // changes under them as it should — and it is the same accessor Home and
  // the Notes hub read, not a second hand-kept list.
  const gradeSubjects = useMemo(() => (grade ? getGradeSubjects(grade) : []), [grade])

  const toggleSubject = (id) => setSubjects((prev) =>
    prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id])

  const finish = useCallback(async (wantsReminders) => {
    setSaving(true)
    setError('')
    // Ask the OS FIRST, while the tap is still a user gesture, and register
    // this device's token. Recording push "on" without a token left reminders
    // with nowhere to go. A refusal still keeps the study-reminder category
    // (in-app and email reminders work without it).
    let pushGranted = false
    if (wantsReminders) {
      try { pushGranted = (await requestPushPermission(currentUser?.uid)) === 'granted' } catch { pushGranted = false }
    }
    try {
      const patch = buildSetupPatch({
        grade,
        school,
        // A subject list identical to the whole grade carries no information
        // — store it as "no narrowing" so a later curriculum change is picked
        // up rather than frozen at whatever the catalogue held today.
        subjects: subjects.length === gradeSubjects.length ? [] : subjects,
        wantsReminders,
        currentPrefs: normalizeNotificationPrefs(userProfile?.notificationPrefs),
        pushGranted,
      })
      await updateProfileFields(patch)
      capture('learner_setup_completed', {
        grade,
        subjectCount: subjects.length,
        reminders: wantsReminders,
      })
      navigate('/dashboard', { replace: true })
    } catch {
      // Never strand a child on a dead screen: the wizard's whole job is one
      // profile write, so the only honest recovery is to offer it again.
      setError('We couldn’t save that. Check your connection and try again.')
      setSaving(false)
    }
  }, [grade, school, subjects, gradeSubjects.length, userProfile, currentUser, updateProfileFields, navigate])

  // A grade that has not opened skips the other steps: there is nothing behind
  // them yet. Home then shows the waitlist screen with the real grade on it.
  const saveOtherGrade = useCallback(async () => {
    setSaving(true)
    setError('')
    try {
      await updateProfileFields(buildSetupPatch({ grade: otherGrade, school, subjects: [] }))
      capture('learner_setup_other_grade', { grade: otherGrade })
      navigate('/dashboard', { replace: true })
    } catch {
      setError('We couldn’t save that. Check your connection and try again.')
      setSaving(false)
    }
  }, [otherGrade, school, updateProfileFields, navigate])

  const back = prevStep(step)
  const index = stepIndex(step)
  // Each step is its own history entry, so the arrow steps back through them as
  // the phone's Back does. Pushing the step before would make Back go forward.
  // Somebody who only came to change their grade can also change their mind. A
  // learner with no grade yet has nowhere else to go, so gets no way out here.
  const leave = useBackTo('/dashboard')
  const canLeave = Boolean(userProfile?.grade)
  const goBack = () => {
    const behind = previousPathFor(readHistoryIdx())
    if (behind?.startsWith('/setup') && behind.includes(`step=${back}`)) stepBack(navigate)
    else goto(back, { replace: true })
  }

  return (
    <div className="lhx">
      <SeoHelmet title="Set up your account" path="/setup" noIndex />
      <div className="lhx-ob">
        <div className="lhx-ob-body">
          {(back || canLeave) && (
            <div className="lhx-back-row">
              {back
                ? <LearnerBackButton label="Back" onClick={goBack} />
                : <LearnerBackButton label={leave.label} onClick={leave.go} />}
              <div className="lhx-back-title">Set up</div>
            </div>
          )}

          <ol className="lhx-ob-steps" aria-label={`Step ${index + 1} of ${SETUP_STEPS.length}`}>
            {SETUP_STEPS.map((s, i) => (
              <li key={s} className={`lhx-ob-step${i <= index ? ' is-on' : ''}`} />
            ))}
          </ol>

          {error && <div className="lhx-ob-error" role="alert">{error}</div>}

          {step === SETUP_STEP.GRADE && (
            <>
              <h1 className="lhx-ob-title">What grade are you in?</h1>
              <p className="lhx-ob-sub">We’ll show only your grade’s lessons, papers and games.</p>
              <div className="lhx-ob-grades">
                {LEARNER_GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className="lhx-ob-grade"
                    aria-pressed={grade === g}
                    onClick={() => { setGrade(g); setOtherGrade(null) }}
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
                        onClick={() => { setOtherGrade(g); setGrade(null) }}
                      >
                        Grade {g}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <label className="lhx-ob-field" htmlFor="setup-school">
                <span className="lhx-ob-field-label">Your school (you can skip this)</span>
                <input
                  id="setup-school"
                  className="lhx-ob-input"
                  type="text"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="e.g. Lusaka Academy"
                  autoComplete="organization"
                  maxLength={SCHOOL_NAME_MAX_LENGTH}
                />
                <span className="lhx-ob-field-hint">Your grown-up sees this when they say okay to your account.</span>
              </label>
            </>
          )}

          {step === SETUP_STEP.SUBJECTS && (
            <>
              <h1 className="lhx-ob-title">Pick your subjects</h1>
              <p className="lhx-ob-sub">
                Choose the ones you’re taking and we show them first. You can change them in Settings.
              </p>
              <ul className="lhx-ob-subjects">
                {gradeSubjects.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className="lhx-ob-subject"
                      aria-pressed={subjects.includes(s.id)}
                      onClick={() => toggleSubject(s.id)}
                    >
                      <span aria-hidden="true">{s.icon}</span>
                      {s.label}
                      <span className="lhx-ob-check" aria-hidden="true">✓</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {step === SETUP_STEP.ZED && (
            <>
              <div className="lhx-ob-hero">
                <img src="/images/characters/poses/zed-waving.webp" alt="" width="118" height="118" />
              </div>
              <h1 className="lhx-ob-title" style={{ textAlign: 'center' }}>Meet Zed</h1>
              <p className="lhx-ob-sub" style={{ textAlign: 'center' }}>
                I’m your study buddy! I host your daily quiz, cheer you on, and show you
                why an answer is right after every question.
              </p>
            </>
          )}

          {step === SETUP_STEP.NOTIFICATIONS && (
            <>
              <div className="lhx-ob-hero">
                <div className="lhx-ob-emoji" aria-hidden="true">🔔</div>
              </div>
              <h1 className="lhx-ob-title" style={{ textAlign: 'center' }}>Stay on track</h1>
              <p className="lhx-ob-sub" style={{ textAlign: 'center' }}>
                Want a gentle daily reminder to keep your streak and get ready for exams?
                You choose — and can change it any time in Settings.
              </p>
            </>
          )}
        </div>

        {/* The footer is the only place the wizard moves forward from, so the
            enabled/disabled state has exactly one source. */}
        <div className="lhx-ob-foot">
        {step === SETUP_STEP.NOTIFICATIONS ? (
          <div className="lhx-btn-stack">
            <button
              type="button"
              className="lhx-btn lhx-btn-primary lhx-btn-block"
              aria-busy={saving || undefined}
              disabled={saving}
              onClick={() => finish(true)}
            >
              {saving ? 'Saving…' : 'Yes, remind me'}
            </button>
            <button
              type="button"
              className="lhx-btn lhx-btn-second lhx-btn-block"
              disabled={saving}
              onClick={() => finish(false)}
            >
              Not now
            </button>
          </div>
        ) : step === SETUP_STEP.GRADE && otherGrade !== null ? (
          <button
            type="button"
            className="lhx-btn lhx-btn-primary lhx-btn-block"
            aria-busy={saving || undefined}
            disabled={saving}
            onClick={saveOtherGrade}
          >
            {saving ? 'Saving…' : `Save Grade ${otherGrade}`}
          </button>
        ) : (
          <button
            type="button"
            className="lhx-btn lhx-btn-primary lhx-btn-block"
            disabled={!canAdvance(step, { grade })}
            onClick={() => goto(nextStep(step))}
          >
            {step === SETUP_STEP.ZED ? 'Nice to meet you!' : 'Continue'}
          </button>
        )}
        </div>
      </div>
    </div>
  )
}
